# Plotmates API

A Node.js + Express + PostgreSQL REST API for gardeners to share grow logs. Users can register, log in, send and accept plotmate requests, and view public, and plotmate-only grow logs.

## Technologies Used

- **Node.js** — runtime
- **Express** — web framework
- **PostgreSQL** (via Supabase) — database
- **pg** — PostgreSQL client / connection pool
- **jsonwebtoken (JWT)** — authentication
- **dotenv** — environment variables

## API endpoints

| Method | Endpoint | Purpose | Token |
| --- | --- | --- | --- |
| GET | `/` | Display welcome message | No |
| POST | `/signup` | Register an account | No |
| POST | `/login` | Log in and receive a token | No |
| GET | `/profile` | View current user profile | Required |
| GET | `/users` | List other users | Required |
| GET | `/grow_logs` | Read permitted grow logs | Required |
| POST | `/grow_logs` | Create a grow log | Required |
| GET | `/plotmates` | List own plotmate records | Required |
| POST | `/plotmates` | Send a plotmate request | Required |
| PATCH | `/plotmates/:id/accept` | Accept an incoming request | Recipient |
| GET | `/preferences` | Retrieve user's dark mode preference | Required |
| PUT | `/preferences` | Save or update user's dark mode preference | Required |

## Grow log visibility

- public logs are visible to all signed-in users.
- plotmates-only logs are visible to the author and accepted plotmates. Pending requests do not grant access.

## Test accounts
{
    "email": "joseph@example.com",
    "password": "GardenTest123!"
}

{
    "email": "joe@example.com",
    "password": "GardenTest123!"
}