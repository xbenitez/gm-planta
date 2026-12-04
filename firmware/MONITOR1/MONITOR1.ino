/*
  GM_PLANTA — MONITOR#1 · v4.0 (envío directo a la plataforma, sin ThingsBoard)
  NodeMCU ESP8266 · Sensor MQ-7 en A0
  Medición: al iniciar y luego cada 45 minutos (20 muestras: promedio, mínimo y máximo).
  Valores ADC SIN calibración ppm.

  Credenciales en secrets.h (ver secrets.example.h). Librerías: solo el core ESP8266.
*/
#include "secrets.h"
#include "gm_planta_cloud.h"

const char* FW_VERSION = "gm-planta MONITOR1 4.0";
const uint8_t PIN_CO = A0;
const uint8_t NUM_MUESTRAS = 20;
const unsigned long INTERVALO = 45UL * 60UL * 1000UL;

gmp::Cloud cloud;
unsigned long ultimaLectura = 0;
bool primeraLectura = true;
unsigned long contador = 0;

void medir() {
  unsigned long suma = 0;
  int minimo = 1023, maximo = 0;
  for (uint8_t i = 0; i < NUM_MUESTRAS; i++) {
    int v = analogRead(PIN_CO);
    suma += v;
    if (v < minimo) minimo = v;
    if (v > maximo) maximo = v;
    delay(15);
  }
  int promedio = suma / NUM_MUESTRAS;
  contador++;
  Serial.printf("\n[MQ-7] Medición %lu · ADC promedio=%d min=%d max=%d (sin calibración ppm)\n", contador, promedio, minimo, maximo);

  gmp::Reading r;
  r.add("CO_raw", promedio);
  r.add("CO_min", minimo);
  r.add("CO_max", maximo);
  gmp::Attributes a;
  a.add("mediciones", (long)contador);
  cloud.submit(r, a);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println(F("\n==== GM_PLANTA - MONITOR#1 (MQ-7) ===="));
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
