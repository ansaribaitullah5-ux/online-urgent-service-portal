# Online Urgent Service Portal

Static Hindi portal with Supabase-backed requests, private document storage, status lookup, and operator login. GitHub Pages serves the frontend; Supabase stores request data and files.

## Important before using real customer documents

- The public `config.js` may contain only the Supabase project URL and anon/publishable key. Never add a `service_role` key, database password, or customer data to this repository.
- Customer files are in a private bucket. Row-level security lets only operator accounts explicitly allowlisted in `private.operators` view request details and files.
- The status lookup requires both the token and the applicant's 10-digit mobile number.
- Enable Supabase Auth email/password and use a strong unique password for each operator. Do not reuse the old demo PIN.
- This starter does not include CAPTCHA/rate limiting. Add abuse protection before advertising the public form widely.

## Configure Supabase

1. Create a Supabase project and open **SQL Editor**.
2. Run [`database/setup.sql`](database/setup.sql) once.
3. In **Authentication → Users**, create an operator user. Copy that user's UUID and run this in the SQL Editor (replace the sample UUID):

   ```sql
   insert into private.operators (user_id) values ('00000000-0000-0000-0000-000000000000');
   ```

4. In Supabase **Project Settings → API**, copy the Project URL and anon/publishable key into `config.js`. These values are intended to be public; never copy the `service_role` key. Keep the `private` schema out of Supabase's exposed API schemas.
5. Confirm email/password sign-in is enabled. Set a strong password for the operator account.

## Publish on GitHub Pages

The workflow at `.github/workflows/pages.yml` deploys the repository root on every push to `main`. In GitHub, open **Settings → Pages**, choose **GitHub Actions** as the build and deployment source, then wait for the workflow to finish. The site URL appears in the Pages settings and the workflow run.

Update `config.js` before using the live form. Until then, the portal intentionally shows a setup warning and will not accept submissions. After configuring Supabase, verify a test request, status lookup, operator login, and private document access before real use.
