/*
  GM_PLANTA — MONITOR#2 · v4.0 (envío directo a la plataforma, sin ThingsBoard)
  ESP8266 · ADS1115 (0x49, GAIN_ONE)
    AIN1 → MQ-7  (monóxido de carbono)
    AIN2 → MQ-135 (indicador multigás de calidad del aire)
    AIN3 → MQ-4  (metano)
  Medición: al iniciar y luego cada 30 minutos (12 muestras por canal).
  Se envían cuentas ADC, mV en el ADS1115 y mV estimados del sensor (factor de divisor 2,
  pendiente de confirmar). Valores SIN calibración ppm.

  Credenciales en secrets.h (ver secrets.example.h).
  Librerías: core ESP8266 + "Adafruit ADS1X15".
*/
#include <Wire.h>
#include <Adafruit_ADS1X15.h>
#include "secrets.h"
#include "gm_planta_cloud.h"

const char* FW_VERSION = "gm-planta MONITOR2 4.0";
const uint8_t ADS_ADDR = 0x49;
const uint8_t PIN_CONTROL = 16;
const uint8_t SDA_PIN = 4;
const uint8_t SCL_PIN = 5;
const uint8_t CANAL_CO = 1, CANAL_MQ135 = 2, CANAL_CH4 = 3;
const float FACTOR_DIVISOR = 2.0f;  // Factor original de la placa; pendiente de confirmar.
const uint8_t NUM_MUESTRAS = 12;
const unsigned long INTERVALO = 30UL * 60UL * 1000UL;

gmp::Cloud cloud;
Adafruit_ADS1115 ads;
bool adsDisponible = false;
unsigned long ultimaLectura = 0;
bool primeraLectura = true;

bool iniciarADS() {
  if (adsDisponible) return true;
  adsDisponible = ads.begin(ADS_ADDR, &Wire);
  if (adsDisponible) ads.setGain(GAIN_ONE);
  else Serial.println(F("ERROR: ADS1115 no detectado (0x49)."));
  return adsDisponible;
}

uint16_t leerADC(uint8_t canal) {
  uint32_t suma = 0;
  for (uint8_t i = 0; i < NUM_MUESTRAS; i++) {
    int16_t v = ads.readADC_SingleEnded(canal);
    suma += v < 0 ? 0 : v;
    delay(30);
    yield();
  }
  return suma / NUM_MUESTRAS;
}

void canal(gmp::Reading& r, const char* prefijo, uint8_t ch) {
  uint16_t adc = leerADC(ch);
  float adc_mV = ads.computeVolts(adc) * 1000.0f;
  float sensor_mV = adc_mV * FACTOR_DIVISOR;
  String k = prefijo;
  r.add((k + "_adc").c_str(), adc);
  r.add((k + "_adc_mV").c_str(), roundf(adc_mV));
  r.add((k + "_mV").c_str(), roundf(sensor_mV));
  Serial.printf("%s: ADC=%u | ADS=%.0f mV | sensor≈%.0f mV\n", prefijo, adc, adc_mV, sensor_mV);
}

void medir() {
  Serial.println(F("\n==== MONITOR#2 · lectura multigás ===="));
  gmp::Reading r;
  gmp::Attributes a;
  bool ok = iniciarADS();
  a.add("ads_ok", ok);
  if (ok) {
    canal(r, "CO", CANAL_CO);
    canal(r, "MQ135", CANAL_MQ135);
    canal(r, "CH4", CANAL_CH4);
  }
  cloud.submit(r, a);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println(F("\n==== GM_PLANTA - MONITOR#2 (MQ-7 / MQ-135 / MQ-4) ===="));
  pinMode(PIN_CONTROL, OUTPUT);
  digitalWrite(PIN_CONTROL, LOW);
  Wire.begin(SDA_PIN, SCL_PIN);
  iniciarADS();
  cloud.begin(WIFI_SSID, WIFI_PASSWORD, FIREBASE_API_KEY, FIREBASE_PROJECT_ID, DEVICE_ID, DEVICE_TOKEN, FW_VERSION);
}

void loop() {
  if (primeraLectura || millis() - ultimaLectura >= INTERVALO) {
    primeraLectura = false;
    ultimaLectura = millis();
    medir();
  }
  cloud.loop();
  delay(10);
}
