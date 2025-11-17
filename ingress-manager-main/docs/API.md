# Ingress Manager API Documentation

## Base URL

```
https://your-domain.com/api/v1
```

## Authentication

API підтримує два типи аутентифікації:

### 1. Session Token (для UI)
- Отримується через `/api/v1/auth/login`
- Зберігається в `localStorage` як `auth-token`
- Використовується автоматично через UI

### 2. API Token (для зовнішніх систем)
- Генерується через UI (Settings → API Tokens)
- Використовується в заголовку `Authorization: Bearer ing_...`
- Токени починаються з префіксу `ing_`

**Приклад:**
```bash
curl -k -X GET https://your-domain.com/api/v1/ingresses \
  -H "Authorization: Bearer ing_your_token_here"
```

---

## Authentication Endpoints

### POST /api/v1/auth/login
Вхід в систему (для UI).

**Request:**
```json
{
  "username": "admin",
  "password": "your-password"
}
```

**Response:**
```json
{
  "token": "session-token-here",
  "expiresAt": "2025-11-06T18:56:00Z"
}
```

### POST /api/v1/auth/logout
Вихід з системи.

**Response:**
```json
{
  "message": "Logged out successfully"
}
```

### GET /api/v1/auth/info
Отримати інформацію про аутентифікацію.

**Response:**
```json
{
  "enabled": true,
  "username": "admin",
  "sessionTimeout": 86400
}
```

---

## API Token Management

**Примітка:** Ці endpoints вимагають session authentication (через UI).

### POST /api/v1/api-tokens
Створити новий API токен.

**Request:**
```json
{
  "name": "CRM Integration",
  "scopes": ["ingresses:read", "ingresses:write", "certificates:read"],
  "expiresAt": "2025-12-31T23:59:59Z"  // optional
}
```

**Response:**
```json
{
  "token": {
    "id": "token-id",
    "name": "CRM Integration",
    "tokenPrefix": "ing_abc123...",
    "createdAt": "2025-11-05T18:00:00Z",
    "scopes": ["ingresses:read", "ingresses:write", "certificates:read"],
    "active": true
  },
  "fullToken": "ing_full_token_here_show_only_once"
}
```

### GET /api/v1/api-tokens
Список всіх API токенів.

**Response:**
```json
{
  "tokens": [
    {
      "id": "token-id",
      "name": "CRM Integration",
      "tokenPrefix": "ing_abc123...",
      "createdAt": "2025-11-05T18:00:00Z",
      "lastUsedAt": "2025-11-05T19:00:00Z",
      "scopes": ["ingresses:read", "ingresses:write"],
      "active": true
    }
  ]
}
```

### GET /api/v1/api-tokens/:id
Отримати інформацію про токен.

### DELETE /api/v1/api-tokens/:id
Видалити токен.

### POST /api/v1/api-tokens/:id/revoke
Відкликати токен (зробити неактивним).

---

## Ingress Endpoints

### GET /api/v1/ingresses
Отримати список всіх Ingress ресурсів.

**Query Parameters:**
- `namespace` (optional) - фільтр по namespace

**Response:**
```json
[
  {
    "name": "my-ingress",
    "namespace": "default",
    "hosts": ["example.com", "www.example.com"],
    "paths": [
      {
        "path": "/",
        "pathType": "Prefix",
        "service": "my-service",
        "port": 80
      }
    ],
    "rules": [
      {
        "host": "example.com",
        "paths": [
          {
            "path": "/",
            "pathType": "Prefix",
            "service": "my-service",
            "port": 80
          }
        ]
      }
    ],
    "tls": [
      {
        "hosts": ["example.com"],
        "secretName": "example-tls"
      }
    ],
    "annotations": {},
    "labels": {},
    "createdAt": "2025-11-05T18:00:00Z"
  }
]
```

### GET /api/v1/ingresses/:namespace/:name
Отримати детальну інформацію про Ingress.

**Response:**
```json
{
  "name": "my-ingress",
  "namespace": "default",
  "hosts": ["example.com"],
  "paths": [...],
  "rules": [...],
  "tls": [...],
  "annotations": {},
  "labels": {},
  "createdAt": "2025-11-05T18:00:00Z",
  "status": {
    "loadBalancerIP": "192.168.1.100",
    "ingressIPs": ["192.168.1.100"],
    "events": [
      {
        "type": "Normal",
        "reason": "Sync",
        "message": "Ingress synced successfully",
        "firstSeen": "2025-11-05T18:00:00Z",
        "lastSeen": "2025-11-05T18:00:00Z",
        "count": 1
      }
    ],
    "dnsStatus": {
      "example.com": {
        "resolved": true,
        "ips": ["192.168.1.100"],
        "resolvedAt": "2025-11-05T18:00:00Z"
      }
    }
  }
}
```

### POST /api/v1/ingresses
Створити новий Ingress.

**Request:**
```json
{
  "name": "my-ingress",
  "namespace": "default",
  "rules": [
    {
      "host": "example.com",
      "paths": [
        {
          "path": "/",
          "pathType": "Prefix",
          "service": "my-service",
          "port": 80
        }
      ]
    }
  ],
  "tls": [
    {
      "hosts": ["example.com"],
      "secretName": "example-tls"
    }
  ],
  "annotations": {
    "nginx.ingress.kubernetes.io/rewrite-target": "/"
  },
  "labels": {
    "app": "my-app"
  }
}
```

**Response:**
```json
{
  "name": "my-ingress",
  "namespace": "default",
  ...
}
```

### PUT /api/v1/ingresses/:namespace/:name
Оновити існуючий Ingress.

**Request:** (те саме що і для POST)

### DELETE /api/v1/ingresses/:namespace/:name
Видалити Ingress.

**Response:**
```json
{
  "message": "Ingress deleted successfully"
}
```

### GET /api/v1/ingresses/:namespace/:name/yaml
Експортувати Ingress як YAML.

**Response:** (YAML текст)

### GET /api/v1/ingresses/:namespace/:name/logs
Отримати логи Nginx Ingress Controller для конкретного Ingress.

**Response:**
```json
{
  "logs": [
    "2025/11/05 18:00:00 [info] GET / HTTP/1.1 200",
    "2025/11/05 18:00:01 [info] GET /api HTTP/1.1 200"
  ],
  "pod": "nginx-ingress-controller-xxx",
  "namespace": "ingress-nginx"
}
```

### GET /api/v1/ingresses/:namespace/:name/status
Отримати статус Ingress (IP, Events, DNS).

**Response:**
```json
{
  "loadBalancerIP": "192.168.1.100",
  "ingressIPs": ["192.168.1.100"],
  "events": [...],
  "dnsStatus": {
    "example.com": {
      "resolved": true,
      "ips": ["192.168.1.100"],
      "resolvedAt": "2025-11-05T18:00:00Z"
    }
  }
}
```

### POST /api/v1/ingresses/:namespace/:name/dns-check
Перевірити DNS резолюцію для хоста Ingress.

**Response:**
```json
{
  "ingress": "default/my-ingress",
  "hosts": ["example.com"],
  "dns": {
    "example.com": {
      "resolved": true,
      "ips": ["192.168.1.100"],
      "resolvedAt": "2025-11-05T18:00:00Z"
    }
  }
}
```

### GET /api/v1/ingresses/logs/:domain
Отримати логи для конкретного домену.

**Response:**
```json
{
  "logs": [...],
  "domain": "example.com",
  "pods": ["nginx-ingress-controller-xxx"]
}
```

---

## Certificate Endpoints

### GET /api/v1/certificates
Отримати список всіх Certificate ресурсів.

**Query Parameters:**
- `namespace` (optional) - фільтр по namespace

**Response:**
```json
[
  {
    "name": "my-certificate",
    "namespace": "default",
    "issuer": "letsencrypt-prod",
    "issuerRef": {
      "name": "letsencrypt-prod",
      "kind": "ClusterIssuer"
    },
    "secretName": "my-certificate-tls",
    "dnsNames": ["example.com", "www.example.com"],
    "status": "Ready",
    "notBefore": "2025-11-01T00:00:00Z",
    "notAfter": "2026-02-01T00:00:00Z",
    "daysUntilExpiry": 88,
    "createdAt": "2025-11-01T00:00:00Z"
  }
]
```

### GET /api/v1/certificates/:namespace/:name
Отримати детальну інформацію про Certificate.

**Response:** (повний об'єкт Certificate)

### POST /api/v1/certificates
Створити новий Certificate.

**Request:**
```json
{
  "name": "my-certificate",
  "namespace": "default",
  "issuerRef": {
    "name": "letsencrypt-prod",
    "kind": "ClusterIssuer"
  },
  "secretName": "my-certificate-tls",
  "dnsNames": ["example.com", "www.example.com"]
}
```

### PUT /api/v1/certificates/:namespace/:name
Оновити Certificate.

### DELETE /api/v1/certificates/:namespace/:name
Видалити Certificate.

### GET /api/v1/certificates/:namespace/:name/yaml
Експортувати Certificate як YAML.

### POST /api/v1/certificates/:namespace/:name/renew
Оновити Certificate (видаляє Secret, щоб cert-manager створив новий).

**Response:**
```json
{
  "message": "Certificate renewal triggered",
  "note": "The secret will be deleted and cert-manager will issue a new certificate"
}
```

---

## Domain Endpoints

### GET /api/v1/ingresses/logs/:domain
Отримати логи для конкретного домену.

**Response:**
```json
{
  "logs": [
    "2025/11/05 18:00:00 [info] GET / HTTP/1.1 200",
    ...
  ],
  "domain": "example.com",
  "pods": ["nginx-ingress-controller-xxx"]
}
```

---

## Namespace Endpoints

### GET /api/v1/namespaces
Отримати список всіх namespaces.

**Response:**
```json
[
  {
    "name": "default",
    "status": "Active"
  },
  {
    "name": "kube-system",
    "status": "Active"
  }
]
```

---

## Issuer Endpoints

### GET /api/v1/issuers
Отримати список Issuer ресурсів.

**Query Parameters:**
- `namespace` (optional) - фільтр по namespace

**Response:**
```json
[
  {
    "name": "letsencrypt-staging",
    "namespace": "default",
    "type": "ACME",
    "server": "https://acme-staging-v02.api.letsencrypt.org/directory"
  }
]
```

### GET /api/v1/clusterissuers
Отримати список ClusterIssuer ресурсів.

**Response:**
```json
[
  {
    "name": "letsencrypt-prod",
    "type": "ACME",
    "server": "https://acme-v02.api.letsencrypt.org/directory"
  }
]
```

---

## API Token Scopes

API токени підтримують наступні scopes:

- `ingresses:read` - читати Ingress ресурси
- `ingresses:write` - створювати/оновлювати/видаляти Ingress
- `certificates:read` - читати Certificate ресурси
- `certificates:write` - створювати/оновлювати/видаляти Certificate
- `domains:read` - читати інформацію про домени
- `domains:write` - повний доступ до доменів
- `*` - повний доступ до всіх ресурсів

**Приклади:**

1. Токен з `ingresses:read` може читати Ingress, але не може створювати
2. Токен з `*` має повний доступ
3. Токен з `ingresses:*` має повний доступ до Ingress (read + write)

---

## Приклади використання

### Створити Ingress через API

```bash
curl -k -X POST https://your-domain.com/api/v1/ingresses \
  -H "Authorization: Bearer ing_your_token_here" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "customer-domain",
    "namespace": "default",
    "rules": [{
      "host": "customer.example.com",
      "paths": [{
        "path": "/",
        "pathType": "Prefix",
        "service": "customer-service",
        "port": 80
      }]
    }]
  }'
```

### Створити Certificate через API

```bash
curl -k -X POST https://your-domain.com/api/v1/certificates \
  -H "Authorization: Bearer ing_your_token_here" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "customer-cert",
    "namespace": "default",
    "issuerRef": {
      "name": "letsencrypt-prod",
      "kind": "ClusterIssuer"
    },
    "secretName": "customer-cert-tls",
    "dnsNames": ["customer.example.com"]
  }'
```

### Отримати список Ingress

```bash
curl -k -X GET https://your-domain.com/api/v1/ingresses \
  -H "Authorization: Bearer ing_your_token_here"
```

### Оновити Ingress

```bash
curl -k -X PUT https://your-domain.com/api/v1/ingresses/default/my-ingress \
  -H "Authorization: Bearer ing_your_token_here" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "my-ingress",
    "namespace": "default",
    "rules": [...]
  }'
```

### Видалити Ingress

```bash
curl -k -X DELETE https://your-domain.com/api/v1/ingresses/default/my-ingress \
  -H "Authorization: Bearer ing_your_token_here"
```

### Отримати статус Ingress

```bash
curl -k -X GET https://your-domain.com/api/v1/ingresses/default/my-ingress/status \
  -H "Authorization: Bearer ing_your_token_here"
```

### Перевірити DNS для Ingress

```bash
curl -k -X POST https://your-domain.com/api/v1/ingresses/default/my-ingress/dns-check \
  -H "Authorization: Bearer ing_your_token_here"
```

### Отримати логи для домену

```bash
curl -k -X GET https://your-domain.com/api/v1/ingresses/logs/example.com \
  -H "Authorization: Bearer ing_your_token_here"
```

### Оновити Certificate

```bash
curl -k -X POST https://your-domain.com/api/v1/certificates/default/my-cert/renew \
  -H "Authorization: Bearer ing_your_token_here"
```

---

## Помилки

### 401 Unauthorized
- Токен не валідний
- Токен відкликаний (revoked)
- Токен застарів (expired)
- Відсутній Authorization header

**Response:**
```json
{
  "error": "Invalid API token"
}
```
або
```json
{
  "error": "token has been revoked"
}
```

### 404 Not Found
- Ресурс не знайдено

**Response:**
```json
{
  "error": "Ingress not found"
}
```

### 400 Bad Request
- Неправильний формат запиту
- Відсутні обов'язкові поля

**Response:**
```json
{
  "error": "Invalid request"
}
```

---

## Rate Limiting

Наразі rate limiting не впроваджено, але рекомендовано:
- Не більше 100 запитів на хвилину на токен
- Використовуйте кешування на стороні клієнта

---

## Best Practices

1. **Зберігайте токени безпечно** - токени показуються тільки один раз при створенні
2. **Використовуйте мінімальні scopes** - надавайте тільки необхідні права
3. **Регулярно ротуйте токени** - створюйте нові токени і видаляйте старі
4. **Використовуйте HTTPS** - для production завжди використовуйте HTTPS
5. **Обробляйте помилки** - перевіряйте статус коди відповідей

---

## Підтримка

Для питань та проблем звертайтесь до документації або створюйте issue в репозиторії.

### DNS Zones

#### GET /api/v1/dns/zones

Returns list of DNS zones managed by the system.

Each zone contains:

- `id`, `name`, `description`
- `nameServers` – effective NS records for delegation
- `nameServerMode` – one of `shared`, `dedicated`, `custom`
  - `shared`: zone uses shared managed nameservers (e.g. `ns1.dnsmanager.cloud`)
  - `dedicated`: system generates nameservers under the zone (e.g. `ns1.example.com`) and automatically maintains glue/A records when DNS server IP is configured
  - `custom`: operator supplies their own external nameservers
- `customNameServers` – list of externally provided NS hosts when mode is `custom`
- `enabled`, `createdAt`, `updatedAt`

#### POST /api/v1/dns/zones

Create new DNS zone.

```json
{
  "name": "example.com",
  "description": "Production zone",
  "enabled": true,
  "labels": {
    "environment": "prod"
  },
  "nameServerMode": "shared"
}
```

Available `nameServerMode` values:

- `"shared"` – use global managed nameservers configured by the platform (e.g. `ns1.dnsmanager.cloud`). You can configure dynamic patterns in `dns.defaultNameServers` such as `ns1.%s.dnsmanager.cloud` or `ns1.{{zone}}.dnsmanager.cloud`; the placeholder will be replaced with a sanitized zone label.
- `"dedicated"` – automatically generate zone-specific nameservers under the zone (requires glue records pointing to your DNS server IP).

When using `"custom"` you must include at least two entries:

```json
{
  "name": "customer.com",
  "nameServerMode": "custom",
  "customNameServers": [
    "ns1.customer-dns.net",
    "ns2.customer-dns.net"
  ]
}
```

