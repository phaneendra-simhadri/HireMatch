FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production ONNXRUNTIME_NODE_INSTALL_CUDA=skip MODEL_CACHE=/models
COPY package.json package-lock.json ./
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci --omit=dev --workspace=api && mkdir /models && chown node /models
COPY api api
USER node
WORKDIR /app/api
EXPOSE 4000
CMD ["node", "src/server.ts"]
