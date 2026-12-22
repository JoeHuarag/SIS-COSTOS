#!/bin/bash
# Se ejecuta solo la primera vez, cuando la base de datos está vacía.
set -euo pipefail
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v propietario="$BD_CLAVE_PROPIETARIO" -v app="$BD_CLAVE_APP" -v keycloak="$BD_CLAVE_KEYCLOAK" <<'SQL'
CREATE ROLE construct_propietario LOGIN PASSWORD :'propietario' NOSUPERUSER NOBYPASSRLS;
CREATE ROLE construct_app         LOGIN PASSWORD :'app'         NOSUPERUSER NOBYPASSRLS;
CREATE ROLE keycloak              LOGIN PASSWORD :'keycloak'    NOSUPERUSER NOBYPASSRLS;
CREATE DATABASE construct OWNER construct_propietario;
CREATE DATABASE keycloak  OWNER keycloak;
REVOKE ALL ON DATABASE construct FROM PUBLIC;
REVOKE ALL ON DATABASE keycloak  FROM PUBLIC;
GRANT CONNECT ON DATABASE construct TO construct_app;
SQL
