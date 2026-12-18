FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY api ./api
COPY cli ./cli
COPY mcp ./mcp
COPY skills ./skills

ENV NODE_ENV=production

CMD ["node", "mcp/stdio.mjs"]
