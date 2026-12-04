#!/bin/sh
# Copia la librería común a cada sketch (Arduino IDE solo compila archivos de la carpeta del sketch).
cd "$(dirname "$0")"
for d in MONITOR1 MONITOR2 MONITOR3; do
  cp common/gm_planta_cloud.h common/gm_planta_certs.h common/secrets.example.h "$d/"
done
echo "Listo."
