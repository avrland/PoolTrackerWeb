# Stage 1: Build React app
FROM node:26-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run test:run -- src/tests/Forecast.test.jsx
RUN npm run build

# Stage 2: Serve with nginx
FROM nginx:1.25-alpine AS production

# Copy built React app
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy nginx config
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
