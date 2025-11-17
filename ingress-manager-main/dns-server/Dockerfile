FROM golang:1.21-alpine AS builder

WORKDIR /app

COPY . .
RUN go mod download



RUN CGO_ENABLED=0 GOOS=linux go build -a -installsuffix cgo -o dns-server ./cmd/dnsserver

FROM alpine:3.19

RUN apk --no-cache add ca-certificates

WORKDIR /app

COPY --from=builder /app/dns-server .

EXPOSE 53/udp
EXPOSE 53/tcp

CMD ["./dns-server"]

