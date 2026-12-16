# Immagine per Render (piano gratuito): Node 20 + ffmpeg/ffprobe.
FROM node:20-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json ./
COPY server.js ./
COPY lib ./lib
COPY public ./public
ENV NODE_ENV=production
# Render imposta PORT da solo; il server ascolta su 0.0.0.0:$PORT.
EXPOSE 4177
CMD ["node", "server.js"]
