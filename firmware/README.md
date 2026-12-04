# Firmware GM_PLANTA (ESP8266 → Firebase directo)

| Sketch | Equipo | Sensores | Frecuencia |
|---|---|---|---|
| `MONITOR1/` | NodeMCU ESP8266 | MQ-7 en A0 (`CO_raw`, `CO_min`, `CO_max`) | 45 min |
| `MONITOR2/` | ESP8266 + ADS1115 0x49 | MQ-7 AIN1, MQ-135 AIN2, MQ-4 AIN3 (`*_adc`, `*_adc_mV`, `*_mV`) | 30 min |
| `MONITOR3/` | ESP8266 + 2 × ADS1115 | 0x48: NO, SO2, HCl · 0x49: CO, CO2, NO2 (`pin_*_V` + estimaciones) | 30 min |

Todas las lecturas están **sin calibrar**. En MONITOR#3, `NO`, `SO2`, `HCL`, `CO`, `CO2` y `NO2` son estimaciones con las fórmulas del firmware anterior, no ppm validados.

## Requisitos (Arduino IDE)

- Placa **ESP8266** (Gestor de tarjetas: `esp8266` de ESP8266 Community, versión 3.x).
- Librería **Adafruit ADS1X15** (solo MONITOR#2 y MONITOR#3).
- No se usan PubSubClient ni ThingsBoard.

## Pasos

1. Copie `secrets.example.h` como `secrets.h` dentro de la carpeta del sketch y complete el Wi-Fi.
2. En la plataforma: **Administración → Dispositivos → Generar token** y pegue el bloque en `secrets.h`.
3. Abra `MONITORx/MONITORx.ino`, elija la placa y cargue.
4. Monitor serie a 115200: debe ver «Sesión iniciada en Firebase» y «Lectura enviada».

`secrets.h` está en `.gitignore`: **nunca** lo suba a GitHub.

## Cómo funciona

`common/gm_planta_cloud.h` (copiado en cada sketch con `./sync.sh`):

- Hora por NTP (para fechar lecturas y validar certificados HTTPS con las raíces de Google, `gm_planta_certs.h`).
- Inicia sesión en Firebase Auth con el token; renueva la sesión cada 50 min.
- Cada medición es una escritura atómica a Firestore: añade la lectura al documento del día y actualiza últimos valores, atributos (firmware, RSSI, IP, memoria, diagnósticos del ADS) y la hora de conexión.
- Sin red, guarda hasta 8 mediciones y las reintenta en orden.

Mensajes útiles del monitor serie:

| Mensaje | Qué hacer |
|---|---|
| `Token inválido` | Generar un token nuevo en la plataforma y actualizar `secrets.h`. |
| `Permiso denegado` | El token fue revocado, es de otro dispositivo (ID distinto) o el dispositivo está inactivo. |
| `Esperando hora NTP` | Revisar salida a internet (puerto 123/UDP). |
| `HTTP -1` | Sin conexión con Google (DNS, firewall o memoria). |

> Este firmware se verificó con pruebas de sintaxis en el servidor y el protocolo (cuerpo exacto de la escritura) se probó contra los emuladores de Firebase. La compilación real para ESP8266 y la prueba en los equipos deben hacerse en el Arduino IDE.
