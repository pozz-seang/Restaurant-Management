FROM node:22-alpine

RUN apk add --no-cache openssl
RUN npm install -g pnpm@12.23.0

WORKDIR /app

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY backend/package.json ./backend/

RUN pnpm install --filter restaurant-management-backend --frozen-lockfile

COPY backend ./backend

WORKDIR /app/backend

RUN pnpm prisma:generate && mkdir -p uploads

EXPOSE 5000

CMD ["sh", "-c", "pnpm exec prisma migrate deploy && node src/server.js"]
