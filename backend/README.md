# ASTRAL Tracker backend

This is the new Django project, using its own SQLite database.

## Local startup

From the repository root, use Python 3.12 or newer:

    python -m venv backend/.venv
    backend/.venv/Scripts/python -m pip install -r backend/requirements.txt
    backend/.venv/Scripts/python backend/manage.py runserver 127.0.0.1:8000

Start the frontend in a second terminal from frontend with npm run dev.
Next.js proxies /api/tracker/ to http://127.0.0.1:8000.

## Google sign-in

Copy backend/.env.example to backend/.env and frontend/.env.example to
frontend/.env.local. Set the same Google Web OAuth client ID in
GOOGLE_OAUTH_CLIENT_ID and NEXT_PUBLIC_GOOGLE_CLIENT_ID. Restart Django and
Next.js after adding it. The ID must be configured in the Google OAuth client for
the local site origin, http://127.0.0.1:3000.

## Current backend modules

The new database includes account sign-in, Cases, Tasks and a shared PDF/Word
document register. The Word template tools scan `{{field_name}}` placeholders,
let staff label fields and mark them required or optional, then generate a Word
draft for review. Generated documents retain version links, approval status and
basic activity history. Document downloads use authenticated API endpoints.

Template output is currently `.docx`. PDF upload/download is supported, but PDF
rendering from templates needs a document-conversion engine and the official
headed-paper file. The document workflow has no AI-provider integration yet; a
remote provider can be connected later without making it a requirement for
template-based generation.

## Team access

The Team area uses editable Tracker roles and module permissions. Starter roles
are Admin, Lawyer, Paralegal and Staff. New self-registered accounts receive the
Staff starter role; an administrator can change that assignment in Team.
Account records are suspended rather than deleted, and role/account changes are
written to the Team activity log. Account creation produces a one-time password
setup link; the app does not send it by email.

After the migration, bootstrap the first Tracker administrator against an
existing account with:

    python backend/manage.py bootstrap_tracker_admin account@example.com

This grants Tracker administrator access to that exact existing email. Sign out
and back in so the browser receives the updated permissions.

Local account sign-up is enabled for development. It defaults to disabled when
DJANGO_DEBUG=false.

Finance models and accounting rules have not been added yet. Migrations in this
project apply only to this new backend database.

## Checks

    python backend/manage.py check
    python backend/manage.py test tracker
