// "Sign in with Google" (Google Identity Services, website only; product owner 2026-11-30). ONE source of truth for both
// sides, like shared/features.ts.
//
// GOOGLE_CLIENT_ID is the Web OAuth client id from Google Cloud Console (APIs & Services > Credentials > OAuth client ID >
// Web application, with the site's origin as an authorised JavaScript origin). It is PUBLIC, not a secret: it is printed in
// every page that shows the Google button, and the Worker only uses it to check the `aud` of Google's ID tokens.
// Empty = Google sign-in OFF (the safe default): the Worker answers 404 on /auth/google and /me/google, and the app hides
// the button. The owner fills it in after creating the client, then rebuilds and redeploys.
export const GOOGLE_CLIENT_ID = '';
