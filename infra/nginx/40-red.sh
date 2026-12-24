#!/bin/sh
# Con RED_DIRECCION, el sistema se publica por HTTPS en la red local.
# La autoridad propia solo puede certificar direcciones privadas y su clave no
# sale de este volumen: tenerla instalada no da acceso a otros sitios.
set -eu
[ -n "${RED_DIRECCION:-}" ] || exit 0
cd /certificado
umask 077

if [ ! -s autoridad.key ] || [ ! -s autoridad.crt ]; then
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -noenc -sha256 -days 3650 \
    -keyout autoridad.key -out autoridad.crt -subj "/O=CONSTRUCT COST/CN=CONSTRUCT COST red local" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "nameConstraints=critical,permitted;IP:10.0.0.0/255.0.0.0,permitted;IP:172.16.0.0/255.240.0.0,permitted;IP:192.168.0.0/255.255.0.0,permitted;DNS:localhost" 2>/dev/null
  rm -f servidor.crt
  echo "Autoridad de la red local creada."
fi
# Se renueva si cambia la dirección o faltan menos de 60 días.
if [ "$(cat direccion 2>/dev/null)" != "$RED_DIRECCION" ] || ! openssl x509 -checkend 5184000 -noout -in servidor.crt >/dev/null 2>&1; then
  openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -noenc -keyout servidor.key -out servidor.csr \
    -subj "/O=CONSTRUCT COST/CN=CONSTRUCT COST en red local" 2>/dev/null
  printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:%s\n' "$RED_DIRECCION" > extensiones
  openssl x509 -req -sha256 -days 800 -in servidor.csr -CA autoridad.crt -CAkey autoridad.key \
    -extfile extensiones -out servidor.crt 2>/dev/null
  rm -f servidor.csr extensiones
  printf %s "$RED_DIRECCION" > direccion
  echo "Certificado emitido para $RED_DIRECCION."
fi

# El enlace antiguo de esta PC lleva a la dirección nueva.
cat > /tmp/red.conf <<FIN
server {
  listen 80;
  location = /salud { access_log off; return 200; }
  location / { return 302 $URL_PUBLICA\$request_uri; }
}
server {
  listen 443 ssl;
  http2 on;
  ssl_certificate /certificado/servidor.crt;
  ssl_certificate_key /certificado/servidor.key;
  ssl_protocols TLSv1.2 TLSv1.3;
  ssl_session_cache shared:ssl:2m;
  if (\$http_host != "${URL_PUBLICA#https://}") { return 302 $URL_PUBLICA\$request_uri; }
  include /etc/nginx/sitio.conf;
}
FIN
sed -i '/^server {/,$d' /etc/nginx/conf.d/default.conf
cat /tmp/red.conf >> /etc/nginx/conf.d/default.conf
