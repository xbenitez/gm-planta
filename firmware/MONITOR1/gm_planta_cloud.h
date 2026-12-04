/*
  GM_PLANTA — cliente de nube para ESP8266 (envío directo a Firebase, sin ThingsBoard).

  Flujo:
    1. Wi-Fi + hora por NTP (necesaria para validar certificados y fechar lecturas).
    2. Inicio de sesión en Firebase Auth con el TOKEN generado por la plataforma
       (correo = <DEVICE_ID>.<credencial>@dispositivos.gmplanta.app, contraseña = secreto).
    3. Cada lectura se envía en UNA escritura atómica a Firestore:
         devices/<DEVICE_ID>/days/<AAAA-MM-DD>  → se añade la lectura (historial)
         devices/<DEVICE_ID>                   → últimos valores, atributos y hora de conexión
    4. Si no hay red, las lecturas esperan en una cola (hasta GMP_QUEUE_SIZE) y se reintentan.

  Seguridad: HTTPS verificado con las raíces de Google; las reglas de Firestore solo
  permiten a este token escribir en SU dispositivo. Las credenciales van en secrets.h
  (archivo que NO se sube a GitHub).

  Mismo protocolo probado en tools/test/emulator/rules.test.ts.
*/
#pragma once

#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecureBearSSL.h>
#include <time.h>
#include <math.h>
#include "gm_planta_certs.h"

#ifndef GMP_QUEUE_SIZE
#define GMP_QUEUE_SIZE 8
#endif

namespace gmp {

static const char* EMAIL_DOMAIN = "dispositivos.gmplanta.app";

/** Conjunto de valores de una medición (solo números finitos; los NaN se omiten). */
class Reading {
 public:
  void clear() { fields_ = ""; count_ = 0; }
  void add(const char* key, float value) {
    if (!isfinite(value)) return;
    if (count_) fields_ += ',';
    fields_ += '"';
    fields_ += key;
    fields_ += "\":{\"doubleValue\":";
    fields_ += String(value, 4);
    fields_ += '}';
    count_++;
  }
  uint8_t count() const { return count_; }
  const String& fields() const { return fields_; }

 private:
  String fields_;
  uint8_t count_ = 0;
};

/** Atributos del dispositivo (diagnóstico): texto, entero o booleano. */
class Attributes {
 public:
  void clear() { fields_ = ""; }
  void add(const char* key, long v) { sep(key); fields_ += "{\"integerValue\":\"" + String(v) + "\"}"; }
  void add(const char* key, bool v) { sep(key); fields_ += String("{\"booleanValue\":") + (v ? "true" : "false") + "}"; }
  void add(const char* key, const String& v) { sep(key); fields_ += "{\"stringValue\":\"" + v + "\"}"; }
  const String& fields() const { return fields_; }

 private:
  void sep(const char* key) {
    if (fields_.length()) fields_ += ',';
    fields_ += '"';
    fields_ += key;
    fields_ += "\":";
  }
  String fields_;
};

class Cloud {
 public:
  void begin(const char* ssid, const char* pass, const char* apiKey, const char* projectId, const char* deviceId, const char* token, const char* fw) {
    ssid_ = ssid;
    pass_ = pass;
    apiKey_ = apiKey;
    projectId_ = projectId;
    deviceId_ = deviceId;
    fw_ = fw;
    String t(token);
    int dot = t.indexOf('.');
    credential_ = dot > 0 ? t.substring(0, dot) : "";
    secret_ = dot > 0 ? t.substring(dot + 1) : "";
    if (!credential_.length() || !secret_.length()) Serial.println(F("[GM] ERROR: DEVICE_TOKEN no tiene el formato <credencial>.<secreto>. Copie el token desde la plataforma."));

    WiFi.mode(WIFI_STA);
    WiFi.persistent(false);
    WiFi.setAutoReconnect(true);
    WiFi.begin(ssid_, pass_);
    configTime(0, 0, "pool.ntp.org", "time.google.com", "time.nist.gov");
    anchors_ = new BearSSL::X509List(GMP_TRUST_ANCHORS);
  }

  /** Encola una medición; se envía de inmediato si hay conexión. */
  void submit(const Reading& r, const Attributes& extra) {
    if (!r.count()) {
      Serial.println(F("[GM] Medición sin valores válidos; no se envía."));
      return;
    }
    time_t now = time(nullptr);
    if (now < 1700000000) {
      Serial.println(F("[GM] Hora aún no sincronizada (NTP); la medición espera la hora para fecharse."));
    }
    if (count_ == GMP_QUEUE_SIZE) {
      Serial.println(F("[GM] Cola llena: se descarta la medición más antigua."));
      head_ = (head_ + 1) % GMP_QUEUE_SIZE;
      count_--;
    }
    uint8_t idx = (head_ + count_) % GMP_QUEUE_SIZE;
    queue_[idx].ts = now;
    queue_[idx].fields = r.fields();
    queue_[idx].attrs = extra.fields();
    count_++;
    lastTry_ = 0;  // intentar ya
  }

  /** Llamar en cada loop(): mantiene la conexión y envía lo pendiente. */
  void loop() {
    if (!count_) return;
    if (lastTry_ && millis() - lastTry_ < retryMs_) return;
    lastTry_ = millis();
    if (WiFi.status() != WL_CONNECTED) {
      Serial.println(F("[GM] Sin Wi-Fi; reintento en 30 s."));
      retryMs_ = 30000;
      return;
    }
    if (!timeReady()) return;
    // Fechar lecturas tomadas antes de tener hora.
    for (uint8_t i = 0; i < count_; i++) {
      Item& it = queue_[(head_ + i) % GMP_QUEUE_SIZE];
      if (it.ts < 1700000000) it.ts = time(nullptr);
    }
    while (count_) {
      if (!ensureAuth()) {
        retryMs_ = 60000;
        return;
      }
      int code = commit(queue_[head_]);
      if (code == 200) {
        head_ = (head_ + 1) % GMP_QUEUE_SIZE;
        count_--;
        retryMs_ = 15000;
        Serial.printf("[GM] Lectura enviada. Pendientes: %u\n", count_);
        continue;
      }
      if (code == 401 || code == 403) idToken_ = "";  // renovar sesión en el próximo intento
      if (code == 403) Serial.println(F("[GM] Permiso denegado: el token fue revocado, es de otro dispositivo o el dispositivo está inactivo."));
      retryMs_ = 60000;
      return;
    }
  }

  uint8_t pending() const { return count_; }

 private:
  struct Item {
    time_t ts = 0;
    String fields;
    String attrs;
  };

  bool timeReady() {
    if (time(nullptr) > 1700000000) return true;
    Serial.println(F("[GM] Esperando hora NTP..."));
    retryMs_ = 5000;
    return false;
  }

  BearSSL::WiFiClientSecure& tls() {
    client_.setTrustAnchors(anchors_);
    client_.setTimeout(15000);
    return client_;
  }

  static String jsonString(const String& body, const char* key) {
    String k = String('"') + key + '"';
    int i = body.indexOf(k);
    if (i < 0) return "";
    i = body.indexOf(':', i + k.length());
    if (i < 0) return "";
    i = body.indexOf('"', i + 1);
    if (i < 0) return "";
    int j = body.indexOf('"', i + 1);
    return j > i ? body.substring(i + 1, j) : "";
  }

  bool ensureAuth() {
    if (idToken_.length() && millis() - tokenAt_ < 50UL * 60UL * 1000UL) return true;
    if (!secret_.length()) return false;
    String email = String(deviceId_) + "." + credential_ + "@" + EMAIL_DOMAIN;
    String body = "{\"email\":\"" + email + "\",\"password\":\"" + secret_ + "\",\"returnSecureToken\":true}";
    HTTPClient http;
    String url = String("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=") + apiKey_;
    if (!http.begin(tls(), url)) {
      Serial.println(F("[GM] No se pudo abrir la conexión con Firebase Auth."));
      return false;
    }
    http.addHeader("Content-Type", "application/json");
    int code = http.POST(body);
    String resp = http.getString();
    http.end();
    if (code != 200) {
      Serial.printf("[GM] Inicio de sesión rechazado (HTTP %d). ", code);
      if (resp.indexOf("INVALID_LOGIN_CREDENTIALS") >= 0 || resp.indexOf("INVALID_PASSWORD") >= 0 || resp.indexOf("EMAIL_NOT_FOUND") >= 0)
        Serial.println(F("Token inválido: genere uno nuevo en la plataforma y actualice secrets.h."));
      else if (code < 0)
        Serial.println(http.errorToString(code));
      else
        Serial.println(resp.substring(0, 200));
      return false;
    }
    idToken_ = jsonString(resp, "idToken");
    tokenAt_ = millis();
    Serial.println(idToken_.length() ? F("[GM] Sesión iniciada en Firebase.") : F("[GM] Respuesta de Auth sin idToken."));
    return idToken_.length() > 0;
  }

  int commit(const Item& it) {
    char day[11];
    struct tm t;
    gmtime_r(&it.ts, &t);
    strftime(day, sizeof(day), "%Y-%m-%d", &t);
    String ts = String((unsigned long)it.ts) + "000";
    String docs = String("projects/") + projectId_ + "/databases/(default)/documents";
    String values = "{\"mapValue\":{\"fields\":{" + it.fields + "}}}";

    String attrs = "\"fw\":{\"stringValue\":\"" + String(fw_) + "\"}";
    attrs += ",\"rssi\":{\"integerValue\":\"" + String(WiFi.RSSI()) + "\"}";
    attrs += ",\"ip\":{\"stringValue\":\"" + WiFi.localIP().toString() + "\"}";
    attrs += ",\"uptime_s\":{\"integerValue\":\"" + String(millis() / 1000UL) + "\"}";
    attrs += ",\"heap\":{\"integerValue\":\"" + String(ESP.getFreeHeap()) + "\"}";
    attrs += ",\"chip\":{\"stringValue\":\"" + String(ESP.getChipId(), HEX) + "\"}";
    attrs += ",\"pending\":{\"integerValue\":\"" + String(count_ - 1) + "\"}";
    if (it.attrs.length()) attrs += "," + it.attrs;

    String body;
    body.reserve(600 + it.fields.length() * 2 + attrs.length());
    body = "{\"writes\":[";
    // 1) Historial del día (se añade la lectura; un reintento no la duplica).
    body += "{\"update\":{\"name\":\"" + docs + "/devices/" + deviceId_ + "/days/" + day + "\",\"fields\":{}},";
    body += "\"updateMask\":{\"fieldPaths\":[]},";
    body += "\"updateTransforms\":[{\"fieldPath\":\"readings\",\"appendMissingElements\":{\"values\":[";
    body += "{\"mapValue\":{\"fields\":{\"ts\":{\"integerValue\":\"" + ts + "\"},\"v\":" + values + "}}}";
    body += "]}}]},";
    // 2) Últimos valores, atributos y hora de conexión del dispositivo.
    body += "{\"update\":{\"name\":\"" + docs + "/devices/" + deviceId_ + "\",\"fields\":{";
    body += "\"latest\":{\"mapValue\":{\"fields\":{\"ts\":{\"integerValue\":\"" + ts + "\"},\"values\":" + values + "}}},";
    body += "\"attributes\":{\"mapValue\":{\"fields\":{" + attrs + "}}}";
    body += "}},\"updateMask\":{\"fieldPaths\":[\"latest\",\"attributes\"]},";
    body += "\"updateTransforms\":[{\"fieldPath\":\"lastSeenAt\",\"setToServerValue\":\"REQUEST_TIME\"}],";
    body += "\"currentDocument\":{\"exists\":true}}";
    body += "]}";

    HTTPClient http;
    String url = String("https://firestore.googleapis.com/v1/") + docs + ":commit";
    if (!http.begin(tls(), url)) {
      Serial.println(F("[GM] No se pudo abrir la conexión con Firestore."));
      return -1;
    }
    http.addHeader("Content-Type", "application/json");
    http.addHeader("Authorization", "Bearer " + idToken_);
    int code = http.POST(body);
    if (code != 200) {
      String resp = http.getString();
      Serial.printf("[GM] Firestore respondió HTTP %d: %s\n", code, code < 0 ? http.errorToString(code).c_str() : resp.substring(0, 200).c_str());
    }
    http.end();
    return code;
  }

  const char* ssid_ = nullptr;
  const char* pass_ = nullptr;
  const char* apiKey_ = nullptr;
  const char* projectId_ = nullptr;
  const char* deviceId_ = nullptr;
  const char* fw_ = nullptr;
  String credential_;
  String secret_;
  String idToken_;
  unsigned long tokenAt_ = 0;
  unsigned long lastTry_ = 0;
  unsigned long retryMs_ = 15000;
  BearSSL::X509List* anchors_ = nullptr;
  BearSSL::WiFiClientSecure client_;
  Item queue_[GMP_QUEUE_SIZE];
  uint8_t head_ = 0;
  uint8_t count_ = 0;
};

}  // namespace gmp
