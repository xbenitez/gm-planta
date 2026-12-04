/*
  GM_PLANTA — MONITOR#3 · v4.0 (envío directo a la plataforma, sin ThingsBoard)
  ESP8266 + 2 × ADS1115 (GAIN_TWOTHIRDS)
    ADS 0x48: A0 = NO, A1 = SO2, A2 = HCl
    ADS 0x49: A1 = CO, A2 = CO2 (MQ-135), A3 = NO2
  Medición: al iniciar y luego cada 30 minutos (9 muestras, se descartan la mayor y la menor).

  IMPORTANTE: NO, SO2, HCL, CO, CO2 y NO2 son ESTIMACIONES con las fórmulas históricas del
  firmware anterior, NO mediciones calibradas en ppm. Los voltajes pin_*_V son la medición directa.

  Credenciales en secrets.h (ver secrets.example.h).
  Librerías: core ESP8266 + "Adafruit ADS1X15".
*/
#include <Wire.h>
#include <Adafruit_ADS1X15.h>
#include <math.h>
#include "secrets.h"
#include "gm_planta_cloud.h"

const char* FW_VERSION = "gm-planta MONITOR3 4.0";
const uint8_t SDA_PIN = 4;
const uint8_t SCL_PIN = 5;
const uint8_t PIN_CONTROL = 16;
const uint8_t ADS_ADDR_0 = 0x48;
const uint8_t ADS_ADDR_1 = 0x49;
const float VOLTS_POR_BIT = 0.0001875f;  // GAIN_TWOTHIRDS
const unsigned long INTERVALO = 30UL * 60UL * 1000UL;

gmp::Cloud cloud;
Adafruit_ADS1115 ads0;
Adafruit_ADS1115 ads1;
unsigned long ultimaLectura = 0;
bool primeraLectura = true;

float mapFloat(float x, float a, float b, float c, float d) { return (x - a) * (d - c) / (b - a) + c; }
float limitar(float x, float lo, float hi) { return x < lo ? lo : (x > hi ? hi : x); }

// 9 muestras, descarta la mayor y la menor, promedia 7. Devuelve voltios en el pin.
float leerVoltaje(Adafruit_ADS1115& ads, uint8_t canal, bool& saturado) {
  int32_t suma = 0;
  int16_t menor = 32767, mayor = 0;
  for (uint8_t i = 0; i < 9; i++) {
    int16_t raw = ads.readADC_SingleEnded(canal);
    if (raw < 0) raw = 0;
    if (raw >= 32760) saturado = true;
    suma += raw;
    if (raw < menor) menor = raw;
    if (raw > mayor) mayor = raw;
    delay(2);
    yield();
  }
  return float(suma - menor - mayor) / 7.0f * VOLTS_POR_BIT;
}

void medir() {
  gmp::Reading r;
  gmp::Attributes a;
  bool saturado = false;
  bool ok48 = ads0.begin(ADS_ADDR_0, &Wire);
  bool ok49 = ads1.begin(ADS_ADDR_1, &Wire);

  if (ok48) {
    ads0.setGain(GAIN_TWOTHIRDS);
    float pinNO = leerVoltaje(ads0, 0, saturado);
    float pinSO2 = leerVoltaje(ads0, 1, saturado);
    float pinHCL = leerVoltaje(ads0, 2, saturado);
    r.add("pin_NO_V", pinNO);
    r.add("pin_SO2_V", pinSO2);
    r.add("pin_HCL_V", pinHCL);
    // Estimaciones históricas (sin calibrar).
    r.add("NO", limitar(mapFloat(pinNO * 2.0f, 2.5f, 3.5f, 0.0f, 250.0f), 0.0f, 250.0f));
    r.add("SO2", limitar(mapFloat(pinSO2, 0.609f, 2.410f, 0.0f, 20.0f), 0.0f, 20.0f));
    r.add("HCL", limitar(mapFloat(pinHCL, 1.993f, 0.801f, 0.0f, 10.0f), 0.0f, 10.0f));
    Serial.printf("0x48 · NO=%.3f V  SO2=%.3f V  HCl=%.3f V\n", pinNO, pinSO2, pinHCL);
  }

  if (ok49) {
    ads1.setGain(GAIN_TWOTHIRDS);
    float pinCO = leerVoltaje(ads1, 1, saturado);
    float pinCO2 = leerVoltaje(ads1, 2, saturado);
    float pinNO2 = leerVoltaje(ads1, 3, saturado);
    r.add("pin_CO_V", pinCO);
    r.add("pin_CO2_V", pinCO2);
    r.add("pin_NO2_V", pinNO2);
    // Fórmulas históricas: recrean las cuentas del ADC anterior (sin calibrar).
    float adcCO = limitar(pinCO / 0.0000625f, 0.0f, 32767.0f);
    float adcNO2 = limitar(pinNO2 / 0.0000625f, 0.0f, 32767.0f);
    r.add("CO", fmaxf(0.0f, mapFloat(adcCO, 0.0f, 20000.0f, 5.0f, 40000.0f)));
    r.add("NO2", fmaxf(0.0f, mapFloat(adcNO2, 0.0f, 65535.0f, 0.05f, 10.0f)));
    const float v = pinCO2 * 2.0f;
    if (v > 0.1f && v < 4.95f) {
      const float rs = 20000.0f * (5.0f / v - 1.0f);
      const float ratio = (rs / 20767.17f) / 5.2735f;
      if (ratio > 0.0f) {
        float estimado = powf(ratio, 1.0f / -0.3503f);
        if (isfinite(estimado)) r.add("CO2", fmaxf(0.0f, estimado));
      }
    }
    Serial.printf("0x49 · CO=%.3f V  CO2=%.3f V  NO2=%.3f V\n", pinCO, pinCO2, pinNO2);
  }

  Serial.printf("ADS 0x48: %s · ADS 0x49: %s%s\n", ok48 ? "OK" : "ERROR", ok49 ? "OK" : "ERROR", saturado ? " · ADC SATURADO" : "");
  a.add("ads0_ok", ok48);
  a.add("ads1_ok", ok49);
  a.add("adc_saturado", saturado);
  cloud.submit(r, a);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println(F("\n==== GM_PLANTA - MONITOR#3 (chimenea) ===="));
  pinMode(PIN_CONTROL, OUTPUT);
  digitalWrite(PIN_CONTROL, LOW);
  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(100000);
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
