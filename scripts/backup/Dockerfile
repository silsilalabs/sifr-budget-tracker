# Sifr nightly backup runner. Everything (pg_dump 17, psql, age, the schedule)
# lives in this image, so the host only needs Docker.
FROM postgres:17-bookworm

ARG SUPABASE_CLI_VERSION=3.8.0
ARG TARGETARCH=amd64

RUN apt-get update \
 && apt-get install -y --no-install-recommends age curl ca-certificates tzdata \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL "https://github.com/supabase/cli/releases/download/v${SUPABASE_CLI_VERSION}/supabase_linux_${TARGETARCH}.tar.gz" \
    | tar -xz -C /usr/local/bin supabase

# The Supabase CLI is only used to print its pg_dump recipes (--dry-run); keep it quiet.
ENV DO_NOT_TRACK=1 SUPABASE_TELEMETRY_DISABLED=1 HOME=/tmp

COPY *.sh *.sql /opt/sifr-backup/
RUN chmod +x /opt/sifr-backup/*.sh
WORKDIR /backups
ENTRYPOINT ["/opt/sifr-backup/entrypoint.sh"]
CMD ["schedule"]
