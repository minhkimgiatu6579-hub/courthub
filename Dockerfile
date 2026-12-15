# Đóng gói CourtHub để chạy trên Hugging Face Spaces (hoặc bất kỳ nơi nào chạy Docker).
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev
COPY . .
ENV NODE_ENV=production
ENV PORT=7860
EXPOSE 7860
USER node
CMD ["node", "src/app.js"]
