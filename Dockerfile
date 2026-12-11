# syntax=docker/dockerfile:1
ARG NODE_VERSION=22.23.5
FROM node:${NODE_VERSION}-bookworm-slim AS tools-build
ARG GIT_VERSION=2.40.0
ARG GIT_SHA256=b17a598fbf58729ef13b577465eb93b2d484df1201518b708b5044ff623bf46d
ARG OPENSSL_VERSION=1.1.1t
ARG OPENSSL_SHA256=8dee9b24bdb1dcbf0c3d1e9b02fb8f6bf22165e807f45adeb7c9677536859d3b

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        build-essential ca-certificates curl libcurl4-openssl-dev \
        libexpat1-dev libssl-dev perl xz-utils zlib1g-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build

RUN curl --fail --silent --show-error --location \
        "https://www.kernel.org/pub/software/scm/git/git-${GIT_VERSION}.tar.xz" \
        --output git.tar.xz \
    && printf '%s  git.tar.xz\n' "$GIT_SHA256" | sha256sum --check - \
    && tar -xf git.tar.xz \
    && cd "git-${GIT_VERSION}" \
    && make -j2 prefix=/opt/git NO_TCLTK=YesPlease NO_GETTEXT=YesPlease \
    && make prefix=/opt/git NO_TCLTK=YesPlease NO_GETTEXT=YesPlease install \
    && test "$(/opt/git/bin/git --version)" = "git version ${GIT_VERSION}"


RUN curl --fail --silent --show-error --location \
        "https://github.com/openssl/openssl/releases/download/OpenSSL_1_1_1t/openssl-${OPENSSL_VERSION}.tar.gz" \
        --output openssl.tar.gz \
    && printf '%s  openssl.tar.gz\n' "$OPENSSL_SHA256" | sha256sum --check - \
    && tar -xf openssl.tar.gz \
    && cd "openssl-${OPENSSL_VERSION}" \
    && ./config --prefix=/opt/openssl --openssldir=/opt/openssl/ssl no-shared \
    && make -j2 \
    && make install_sw install_ssldirs \
    && /opt/openssl/bin/openssl version | grep -F "OpenSSL ${OPENSSL_VERSION} "

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ARG TRACKER_UID=999
ARG TRACKER_GID=988

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates libcurl4 libexpat1 openssh-client perl util-linux zlib1g \
    && rm -rf /var/lib/apt/lists/*

COPY --from=tools-build /opt/git /opt/git
COPY --from=tools-build /opt/openssl /opt/openssl

RUN rmdir /opt/openssl/ssl/certs \
    && ln -s /etc/ssl/certs /opt/openssl/ssl/certs \
    && ln -s /etc/ssl/certs/ca-certificates.crt /opt/openssl/ssl/cert.pem

ENV PATH="/opt/git/bin:/opt/openssl/bin:${PATH}" \
    NODE_ENV=production \
    DATABASE_PATH=/var/lib/tracker/bot.sqlite \
    WHATSAPP_AUTH_DIR=/var/lib/tracker/whatsapp

WORKDIR /app

COPY --chmod=0755 deploy/container-entrypoint.sh /usr/local/bin/tracker-entrypoint
COPY --chmod=0755 deploy/container-runtime.sh /usr/local/bin/tracker-runtime

RUN chown node:node /app \
    && sh -n /usr/local/bin/tracker-entrypoint \
    && sh -n /usr/local/bin/tracker-runtime

RUN groupadd --system --gid "$TRACKER_GID" tracker \
    && useradd --system --uid "$TRACKER_UID" --gid "$TRACKER_GID" \
        --home-dir /var/lib/tracker --no-create-home --shell /usr/sbin/nologin tracker

USER node

ENTRYPOINT ["/usr/local/bin/tracker-entrypoint"]
CMD ["start"]
