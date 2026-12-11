# Fluxx Camera Rentals

Fluxx is a camera rental website with a React interface, Express API, and MongoDB storage. Customers can create accounts, request equipment, provide contact information, and attach a payment confirmation image. Administrators can manage equipment and review rental orders by status.

## Local setup

Requirements: Node.js 22.12 or newer and MongoDB Community Server.

1. Start the MongoDB Windows service.
2. Copy .env.example to .env and set the administrator email, a unique password of at least 12 characters, and a random JWT_SECRET of at least 32 characters.
3. Set MONGODB_URI to your local MongoDB connection string. For example: mongodb://127.0.0.1:27017/torres_camera_rental.
4. In PowerShell, install dependencies with `npm.cmd ci` (this works even when Windows blocks PowerShell scripts).
5. Start the API with `npm.cmd run server`.
6. In a second PowerShell window, start the development website with `npm.cmd run dev` and open the local URL Vite prints.

The API creates the configured administrator account on first startup if it does not already exist. The equipment catalog starts empty; sign in as administrator and add actual inventory.

## Production deployment

Deploy as one Node.js web service with a hosted MongoDB database. Set these environment variables in the hosting service:

- NODE_ENV=production
- MONGODB_URI to the hosted database connection string.
- ADMIN_EMAIL and ADMIN_PASSWORD for the initial administrator account.
- JWT_SECRET to a random value of at least 32 characters.
- ADMIN_NAME (optional).
- PORT is supplied by most hosting providers.

Use npm ci && npm run build as the build command and npm start as the start command. Express serves the built website and API from the same service. Do not commit or upload .env; configure deployment secrets in the host dashboard.

## Equipment photos and payment confirmation

Equipment photos and payment confirmation images accept JPG, PNG, or WebP files up to 5 MB. The image data is stored in MongoDB with the equipment or rental record. Customers should hide unrelated account details before attaching a payment image. The site also includes a dark mode switch and centered notices for form and request errors.

Fluxx records payment confirmation images for administrator review. It does not process payments.

## Account security

Signed-in users can change their password from the account header. The Forgot password link explains the administrator-assisted recovery process; the administrator can set a temporary password from Manage accounts, and the account must change it after signing in. No email service is configured. Administrators can review account names, email addresses, and roles, reset passwords, or remove access. Passwords are stored as hashes and are never displayed.

## API

- GET /api/health
- POST /api/auth/signup, POST /api/auth/login, GET /api/auth/me
- GET, POST /api/equipment; GET, PUT, DELETE /api/equipment/:id
- GET, POST /api/rentals; GET, PATCH, DELETE /api/rentals/:id

The Postman collection is in postman/. Set its baseUrl, adminEmail, and adminPassword variables before running the requests.


