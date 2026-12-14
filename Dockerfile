FROM node:24-trixie-slim@sha256:4d00acb4bcc42c454c4eb801526f7ad7f772ea3bd4fd168c5cc2e384abcbb9d4 AS build
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci --ignore-scripts --no-audit --no-fund

COPY apps ./apps
COPY packages ./packages
RUN npm run build

FROM build AS production-dependencies
RUN npm ci --omit=dev --workspace @rawmat/server --workspace @rawmat/shared --ignore-scripts --no-audit --no-fund \
    && mkdir /data

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe AS node-runtime

FROM gcr.io/distroless/base-nossl-debian13:nonroot@sha256:a6d287ece9070d33e24682f426e24c95f3ee30ca5a5ffc0826d6be87aba0441b
# Official Node bundles TLS and compression; copy only its loaded C++ runtime dependencies.
COPY --from=node-runtime /nodejs /nodejs
COPY --from=node-runtime /usr/lib/x86_64-linux-gnu/libstdc++.so.6* /usr/lib/x86_64-linux-gnu/
COPY --from=node-runtime /usr/lib/x86_64-linux-gnu/libgcc_s.so.1 /usr/lib/x86_64-linux-gnu/
# Keep the copied Debian packages discoverable in vulnerability scans and the SBOM.
COPY --from=node-runtime /var/lib/dpkg/status.d/libstdc++6* /var/lib/dpkg/status.d/
COPY --from=node-runtime /var/lib/dpkg/status.d/libgcc-s1* /var/lib/dpkg/status.d/
COPY --from=node-runtime /var/lib/dpkg/status.d/gcc-14-base* /var/lib/dpkg/status.d/
COPY --from=node-runtime /usr/share/doc/libstdc++6 /usr/share/doc/libstdc++6
COPY --from=node-runtime /usr/share/doc/libgcc-s1 /usr/share/doc/libgcc-s1
COPY --from=node-runtime /usr/share/doc/gcc-14-base /usr/share/doc/gcc-14-base
WORKDIR /app
ENV NODE_ENV=production DATABASE_PATH=/data/rawmat.sqlite BRANDING_PATH=/app/branding

COPY --from=production-dependencies --chown=10001:10001 /data /data
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=build /app/apps/server/package.json ./apps/server/package.json
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/server/migrations ./apps/server/migrations
COPY --from=build /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/node_modules/@fontsource/tajawal/LICENSE ./licenses/Tajawal-OFL.txt

USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["/nodejs/bin/node", "apps/server/dist/healthcheck.js"]
ENTRYPOINT ["/nodejs/bin/node"]
CMD ["apps/server/dist/index.js"]
