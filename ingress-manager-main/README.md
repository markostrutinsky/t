# Ingress Manager

Управління Kubernetes Ingress ресурсами через веб-інтерфейс та API.

## 📚 Документація

- [API Documentation](./docs/API.md) - Повна документація API endpoints UI

UI менеджер для управління Ingress ресурсами Nginx в Kubernetes.

## Структура проекту

- `frontend/` - React + TypeScript + Vite frontend з TailwindCSS
- `backend/` - Go backend з Gin та Kubernetes client
- `helm/ingress-manager/` - Helm chart для деплою в Kubernetes

### Вбудована DNS інтеграція

За замовчуванням додаток створює NS запити у зоні `dnsmanager.cloud` (формат `ns1.<slug>.dnsmanager.cloud`).
Для цього необхідно:

- передати IP вашого DNS сервера у `dns.dnsServerIP` або список у `dns.dnsServerIPs` (values або ConfigMap `ingress-manager-dns-config`).
- надати Cloudflare API токен з доступом до зони `dnsmanager.cloud` через секрет (типово `ingress-manager-cloudflare`, ключ `api-token`) або встановити `dns.cloudflare.apiTokenSecret.*` у Helm values.
- за потреби підняти вбудований DNS-сервер (`dns.server.enabled=true`). Він запускає авторитетний DNS на порту 53 (UDP/TCP) та читає зони з секрету `ingress-manager-dns`. Сервіс типу `LoadBalancer` поверне дві IP адреси, які можна використати як glue-записи для кастомних NS.

Користувацька Cloudflare інтеграція у UI залишається опціональною й не впливає на базове оновлення NS записів для `dnsmanager.cloud`.

## Швидкий старт з Helm

### Встановлення

```bash
# Встановити в кластер
helm install ingress-manager ./helm/ingress-manager -n ingress-manager --create-namespace

# З увімкненим Ingress
helm install ingress-manager ./helm/ingress-manager -n ingress-manager --create-namespace \
  --set frontend.ingress.enabled=true \
  --set frontend.ingress.hosts[0].host=ingress-manager.example.com
```

### Перевірка статусу

```bash
kubectl get pods -n ingress-manager
kubectl get svc -n ingress-manager
kubectl logs -n ingress-manager -l app.kubernetes.io/component=backend
```

### Доступ до UI

Якщо Ingress увімкнено:
```bash
# Додати запис в /etc/hosts або налаштувати DNS
# ingress-manager.example.com -> <Ingress IP>
```

Якщо Ingress не увімкнено, використайте port-forward:
```bash
kubectl port-forward -n ingress-manager svc/ingress-manager-frontend 5173:80
# Відкрити http://localhost:5173
```

## Локальна розробка

### Backend (Go)

```bash
cd backend
go mod download
go run main.go
```

Backend запуститься на порту 8080 і автоматично використовує in-cluster config, якщо запущений в Kubernetes, або `~/.kube/config` для локальної розробки.

### Frontend (React)

```bash
cd frontend
npm install
npm run dev
```

Frontend запуститься на порту 5173.

## Docker

### Збірка образів

```bash
# Backend
cd backend
docker build -t ingress-manager-backend:latest .

# Frontend
cd frontend
docker build -t ingress-manager-frontend:latest .
```

### Push образів в registry

```bash
# Встановити registry
export REGISTRY=your-registry.com

# Backend
docker tag ingress-manager-backend:latest $REGISTRY/ingress-manager-backend:latest
docker push $REGISTRY/ingress-manager-backend:latest

# Frontend
docker tag ingress-manager-frontend:latest $REGISTRY/ingress-manager-frontend:latest
docker push $REGISTRY/ingress-manager-frontend:latest
```

### Встановлення з образами з registry

```bash
helm install ingress-manager ./helm/ingress-manager \
  --set image.backend.repository=$REGISTRY/ingress-manager-backend \
  --set image.frontend.repository=$REGISTRY/ingress-manager-frontend
```

## Helm Chart

### Конфігурація

Основні параметри в `helm/ingress-manager/values.yaml`:

- `serviceAccount.create` - створювати ServiceAccount (true)
- `rbac.create` - створювати RBAC ресурси (true)
- `backend.replicaCount` - кількість реплік backend
- `frontend.ingress.enabled` - увімкнути Ingress для frontend

### Оновлення

```bash
helm upgrade ingress-manager ./helm/ingress-manager
```

### Видалення

```bash
helm uninstall ingress-manager -n ingress-manager
```

Детальніше в [helm/ingress-manager/README.md](helm/ingress-manager/README.md)

## Функціонал

✅ Перегляд всіх Ingress ресурсів з фільтрацією по namespace  
✅ Пошук по імені, namespace або hosts  
✅ Детальний перегляд Ingress ресурсу  
✅ Створення нового Ingress з правилами та paths  
✅ Редагування існуючого Ingress  
✅ Видалення Ingress ресурсів  
✅ Сучасний UI з TailwindCSS  
✅ Автоматичне використання ServiceAccount для доступу до Kubernetes API  
✅ RBAC налаштування для безпечного доступу  

## API Endpoints

- `GET /api/v1/ingresses?namespace=<ns>` - Отримати всі Ingress ресурси (опціонально фільтр по namespace)
- `GET /api/v1/ingresses/:namespace/:name` - Отримати конкретний Ingress
- `POST /api/v1/ingresses` - Створити новий Ingress
- `PUT /api/v1/ingresses/:namespace/:name` - Оновити Ingress
- `DELETE /api/v1/ingresses/:namespace/:name` - Видалити Ingress
- `GET /api/v1/namespaces` - Отримати список namespace'ів
- `GET /health` - Health check endpoint

## Requirements

- Kubernetes >= 1.19
- Helm >= 3.0
- Nginx Ingress Controller (для Ingress ресурсів)

