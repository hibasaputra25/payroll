# ---------- Build stage ----------
FROM node:24-alpine AS build
WORKDIR /app

# Install dependencies (memanfaatkan cache layer)
COPY package*.json ./
RUN npm ci

# Build frontend (Vite) + typecheck server
COPY . .
RUN npm run build

# ---------- Runtime stage ----------
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
# Railway menyuntikkan PORT secara dinamis; 3001 hanya fallback lokal.
ENV PORT=3001

# Dependensi produksi saja — `tsx` sudah dipindah ke `dependencies` karena dipakai
# oleh `npm start` untuk menjalankan server TypeScript.
COPY package*.json ./
RUN npm ci --omit=dev

# Salin hasil build + kode server (runtime memakai tsx untuk server/*.ts)
COPY --from=build /app/dist ./dist
COPY --from=build /app/tsconfig.server.json ./
COPY --from=build /app/server ./server

# Jalankan sebagai user non-root
RUN addgroup -S app && adduser -S app -G app && chown -R app:app /app
USER app

EXPOSE 3001

# Health check memakai endpoint yang sudah ada (/api/health).
# `wget` tersedia di busybox (image alpine), jadi tidak perlu install tambahan.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=5 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" > /dev/null || exit 1

CMD ["npm", "start"]
