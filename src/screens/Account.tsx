// Account screens: create an account, log in, reset with the recovery code, the one-time "save your recovery code"
// screen, and "complete your account". CR-003 (2026-10-11): an account is required, with full name, email, Sri Lankan
// mobile and date of birth, each with its stated purpose and recorded consent (shared/contact.ts, migration 0007).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Check, Copy, Eye, EyeOff, KeyRound, ShieldCheck, TriangleAlert } from 'lucide-react';
import type { ProfileInput } from '../../shared/api.ts';
import { PASSWORD_MAX, PASSWORD_MIN, USERNAME_RE, normaliseUsername, type Extras, type MeResponse } from '../../shared/account.ts';
import { ApiFailure, googleSignIn, logIn, recover, saveContact, signUp } from '../account.ts';
import { decodeCredentialPayload, googleAvailable, mountGoogleButton, releaseGoogleButton, type GoogleButtonText } from '../google.ts';
import { parseContact, CONSENT_VERSION, type Contact, type ContactField } from '../../shared/contact.ts';
import { getLang, t } from '../i18n/index.ts';
import { DEMO_CONTACT, DEMO_USERNAME, demoOn } from '../demo.ts';
import { Rich } from '../i18n/Rich.tsx';

type Mode = 'signup' | 'login' | 'recover';
const EMPTY: Contact = { fullName: '', email: '', mobile: '', birthDate: '' };
const fieldError = (f: ContactField) => t(`ct.err.${f}`);
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** The consent box: the same consent version (CONSENT_VERSION) whatever the wording around it. */
function ConsentBox({ checked, onChange, bad, text }: { checked: boolean; onChange: (b: boolean) => void; bad: boolean; text: string }) {
  return (
    <label className="check-row" style={{ alignItems: 'flex-start' }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} aria-invalid={bad} />
      <span className="body-m">{text}</span>
    </label>);
}

/** The four contact details and (unless the caller shows it itself) the consent box, shared by sign-up, the Google
 *  sign-up's optional "save my details" and "complete your account". */
function ContactFields({ value, onChange, consent, setConsent, bad, withConsent = true }: { value: Contact; onChange: (c: Contact) => void;
  consent: boolean; setConsent: (b: boolean) => void; bad: ContactField | null; withConsent?: boolean }) {
  const set = (k: keyof Contact) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  return (
    <>
      <label className="field"><span>{t('ct.name')}</span>
        <input className="input" value={value.fullName} onChange={set('fullName')} autoComplete="name" maxLength={80} aria-invalid={bad === 'fullName'} /></label>
      <label className="field"><span>{t('ct.email')}</span>
        <input className="input" type="email" value={value.email} onChange={set('email')} autoComplete="email" inputMode="email" maxLength={254} aria-invalid={bad === 'email'} /></label>
      <label className="field"><span>{t('ct.mobile')}</span>
        <input className="input" type="tel" value={value.mobile} onChange={set('mobile')} autoComplete="tel" inputMode="tel" placeholder="071 234 5678" maxLength={20} aria-invalid={bad === 'mobile'} />
        <span className="helper">{t('ct.mobileHelp')}</span></label>
      <label className="field"><span>{t('ct.dob')}</span>
        <input className="input" type="date" value={value.birthDate} onChange={set('birthDate')} max={todayIso()} autoComplete="bday" aria-invalid={bad === 'birthDate'} /></label>
      <p className="helper" style={{ margin: 0 }}>{t('ct.notVerified')}</p>
      <div className="alert info" style={{ margin: 0 }}><ShieldCheck size={20} aria-hidden="true" /><span>{t('ct.purpose')}</span></div>
      {withConsent && <ConsentBox checked={consent} onChange={setConsent} bad={bad === 'consent'} text={t('ct.consent')} />}
    </>);
}

/** The username box (sign-up, log in, reset, and the Google sign-up). */
function UsernameField({ value, onChange, invalid, help, error }: { value: string; onChange: (v: string) => void; invalid: boolean;
  help: boolean; error?: string | null }) {
  return (
    <label className="field">
      <span>{t('auth.username')}</span>
      <input className="input" value={value} onChange={e => onChange(e.target.value)} autoComplete="username"
        autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={24} aria-invalid={invalid} />
      {help && <span className="helper">{t('auth.usernameHelp')}</span>}
      {error && <span className="error-text" role="alert">{error}</span>}
    </label>);
}

/** The senior invite code (optional, folded away), for both sign-ups. */
function InviteField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string | null }) {
  return (
    <details className="exact" open={!!error || undefined}>
      <summary className="source-link"><KeyRound size={14} aria-hidden="true" />{t('auth.senior')}</summary>
      <label className="field">
        <span>{t('auth.invite')}</span>
        <input className="input" value={value} onChange={e => onChange(e.target.value)} autoCapitalize="characters" autoCorrect="off"
          spellCheck={false} maxLength={24} placeholder="XXXX-XXXX-XXXX-XXXX" aria-invalid={!!error} />
        <span className="helper">{t('auth.inviteHelp')}</span>
        {error && <span className="error-text" role="alert">{error}</span>}
      </label>
    </details>);
}

// ---------------------------------------------------------------- Sign in with Google (website only, src/google.ts)
/** Google's own button. Google's script loads only when this mounts; nothing renders when Google sign-in is off. */
export function GoogleButton({ text, onCredential }: { text: GoogleButtonText; onCredential: (credential: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(onCredential);
  useEffect(() => { latest.current = onCredential; });
  const [failed, setFailed] = useState(false);
  const lang = getLang();
  useEffect(() => {
    const el = ref.current;
    if (!el || !googleAvailable()) return;
    let live = true;
    const h = (credential: string) => { if (live) latest.current(credential); };
    mountGoogleButton(el, text, h).catch(() => { if (live) setFailed(true); });
    return () => { live = false; releaseGoogleButton(h); };
  }, [text, lang]);
  if (!googleAvailable()) return null;
  if (failed) return <p className="helper" role="status">{t('gg.unavailable')}</p>;
  return <div ref={ref} className="g-btn" />;
}

/** The Google button, its privacy line and the "or" divider above the username + password form. */
function GoogleSection({ text, busy, onCredential }: { text: GoogleButtonText; busy: boolean; onCredential: (credential: string) => void }) {
  return (
    <div className="stack" style={{ gap: 10 }}>
      <GoogleButton text={text} onCredential={onCredential} />
      {busy && <p className="helper" role="status" style={{ textAlign: 'center' }}>{t('gg.busy')}</p>}
      <p className="helper" style={{ textAlign: 'center' }}><ShieldCheck size={14} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 4 }} />
        {t('gg.privacy')}</p>
      <div className="or-divider" role="separator"><span>{t('gg.or')}</span></div>
    </div>);
}

type GoogleBad = ContactField | 'username' | 'inviteCode' | null;
const CONTACT_FIELDS: readonly string[] = ['fullName', 'email', 'mobile', 'birthDate', 'consent'];

/** First Google sign-in: a username and consent only. Contact details are optional and all-or-nothing (prefilled from
 *  Google's verified name and email); the credential stays in React state only. 201 = the usual recovery-code screen. */
function GoogleFinish({ credential, prefill, profile, extras, onSignedUp, onCancel }: { credential: string;
  prefill: { fullName?: string; email?: string }; profile: ProfileInput | null; extras: Extras;
  onSignedUp: (username: string, recoveryCode: string) => void; onCancel: () => void }) {
  const [username, setUsername] = useState('');
  const [consent, setConsent] = useState(false);
  const [save, setSave] = useState(false);
  const [contact, setContact] = useState<Contact>({ ...EMPTY, fullName: prefill.fullName ?? '', email: prefill.email ?? '' });
  const [invite, setInvite] = useState('');
  const [bad, setBad] = useState<GoogleBad>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const u = normaliseUsername(username);
    if (!USERNAME_RE.test(u)) { setBad('username'); setError(t('auth.err.username')); return; }
    let saved: Contact | undefined;
    if (save) {
      const p = parseContact(contact, consent ? CONSENT_VERSION : null, todayIso());
      if (!p.ok) { setBad(p.field); setError(fieldError(p.field)); return; }
      saved = p.contact;
    } else if (!consent) { setBad('consent'); setError(fieldError('consent')); return; }
    setBad(null); setBusy(true);
    try {
      const r = await googleSignIn(credential, { username: u, consent: CONSENT_VERSION, profile, extras,
        ...(saved ? { contact: saved } : {}), ...(invite.trim() ? { inviteCode: invite.trim() } : {}) });
      onSignedUp(r.username, r.recoveryCode);
    } catch (x) {
      if (x instanceof ApiFailure && x.field && CONTACT_FIELDS.includes(x.field)) { setBad(x.field as ContactField); setError(fieldError(x.field as ContactField)); }
      else if (x instanceof ApiFailure && (x.field === 'username' || x.field === 'inviteCode')) { setBad(x.field); setError(x.message); }
      else { setBad(null); setError(x instanceof ApiFailure ? x.message : t('auth.err.generic')); }
    } finally { setBusy(false); }
  }

  const fieldMsg = (f: GoogleBad) => (bad === f ? error : null);
  const general = bad !== 'username' && bad !== 'inviteCode' ? error : null;
  const clearContactError = () => { if (bad && bad !== 'username' && bad !== 'inviteCode') { setBad(null); setError(null); } };
  return (
    <form className="stack" style={{ gap: 14 }} onSubmit={submit} noValidate>
      <div className="stack" style={{ gap: 4 }}>
        <h1 className="screen-title">{t('gg.finishH')}</h1>
        <p className="subtitle">{t('gg.finishLead')}</p>
      </div>
      <div className="card stack" style={{ gap: 14 }}>
        <UsernameField value={username} onChange={setUsername} invalid={bad === 'username'} help error={fieldMsg('username')} />
        <label className="check-row" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={save} onChange={e => { setSave(e.target.checked); clearContactError(); }} />
          <span className="stack" style={{ gap: 2 }}><span className="body-m">{t('gg.saveContact')}</span>
            <span className="helper">{t('gg.saveContactHelp')}</span></span>
        </label>
        {save && <ContactFields value={contact} onChange={setContact} consent={consent} setConsent={setConsent}
          bad={bad && CONTACT_FIELDS.includes(bad) ? bad as ContactField : null} withConsent={false} />}
        <ConsentBox checked={consent} onChange={setConsent} bad={bad === 'consent'} text={save ? t('ct.consent') : t('gg.consent')} />
        <InviteField value={invite} onChange={setInvite} error={fieldMsg('inviteCode')} />
      </div>
      {general && <div className="alert error" role="alert"><TriangleAlert size={20} aria-hidden="true" />{general}</div>}
      <button className="btn filled block" type="submit" disabled={busy}>{busy ? t('gg.creating') : t('auth.btn.signup')}</button>
      <button type="button" className="btn text" style={{ alignSelf: 'center' }} onClick={onCancel} disabled={busy}>{t('gg.restart')}</button>
    </form>);
}

/** CR-003: accounts made before contact details were required complete them here (also used to edit them). */
export function CompleteContactScreen({ initial, onDone }: { initial: Contact | null; onDone: (me: MeResponse) => void }) {
  const [c, setC] = useState<Contact>(initial ?? EMPTY);
  const [consent, setConsent] = useState(!!initial);
  const [bad, setBad] = useState<ContactField | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null);
    const p = parseContact(c, consent ? CONSENT_VERSION : null, todayIso());
    if (!p.ok) { setBad(p.field); setError(fieldError(p.field)); return; }
    setBad(null); setBusy(true);
    try { onDone(await saveContact(p.contact)); }
    catch (x) { setError(x instanceof ApiFailure && x.field ? fieldError(x.field as ContactField) : x instanceof ApiFailure ? x.message : t('auth.err.generic')); }
    finally { setBusy(false); }
  };
  return (
    <form className="stack" style={{ gap: 14 }} onSubmit={submit} noValidate>
      <div className="stack" style={{ gap: 4 }}>
        <h1 className="screen-title">{initial ? t('ct.yours') : t('ct.completeH')}</h1>
        {!initial && <p className="subtitle">{t('ct.completeSub')}</p>}
      </div>
      <div className="card stack" style={{ gap: 14 }}><ContactFields value={c} onChange={setC} consent={consent} setConsent={setConsent} bad={bad} /></div>
      {error && <div className="alert error" role="alert"><TriangleAlert size={20} aria-hidden="true" />{error}</div>}
      <button className="btn filled block" type="submit" disabled={busy}>{busy ? t('ct.saving') : t('ct.save')}</button>
    </form>);
}

function PasswordField({ label, value, onChange, autoComplete, invalid }: { label: string; value: string; onChange: (v: string) => void;
  autoComplete: 'new-password' | 'current-password'; invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <label className="field">
      <span>{label}</span>
      <span className="input-wrap">
        <input className="input" type={show ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)}
          autoComplete={autoComplete} aria-invalid={invalid} maxLength={PASSWORD_MAX} />
        <button type="button" className="icon-btn" onClick={() => setShow(s => !s)} aria-label={show ? t('auth.hide') : t('auth.show')}>
          {show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
      </span>
    </label>
  );
}

export function AuthScreen({ mode, profile, extras, go, onSignedUp, onLoggedIn }: {
  mode: Mode; profile: ProfileInput | null; extras: Extras; go: (to: string) => void;
  onSignedUp: (username: string, recoveryCode: string) => void; onLoggedIn: (me: MeResponse) => void;
}) {
  const demo = mode === 'signup' && demoOn();                        // ?demo=kasun: prefilled for the recording (src/demo.ts)
  const [username, setUsername] = useState(demo ? DEMO_USERNAME : '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [invite, setInvite] = useState('');
  const [contact, setContact] = useState<Contact>(demo ? DEMO_CONTACT : EMPTY);
  const [consent, setConsent] = useState(false);
  const [badField, setBadField] = useState<ContactField | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  // Google: the ID token of a first-time Google sign-in, kept in React state only (never storage) until the account exists.
  const [google, setGoogle] = useState<{ credential: string; prefill: { fullName?: string; email?: string } } | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);

  const u = normaliseUsername(username);
  const problem =
    !USERNAME_RE.test(u) ? t('auth.err.username')
    : mode === 'recover' && code.replace(/[^A-Za-z0-9]/g, '').length !== 16 ? t('auth.err.code')
    : password.length < (mode === 'login' ? 1 : PASSWORD_MIN) ? (mode === 'login' ? t('auth.err.pw') : t('auth.err.pwShort', { n: PASSWORD_MIN }))
    : mode !== 'login' && password !== confirm ? t('auth.err.match')
    : null;
  const contactCheck = mode === 'signup' ? parseContact(contact, consent ? CONSENT_VERSION : null, todayIso()) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true); setError(null);
    if (problem || busy) return;
    if (contactCheck && !contactCheck.ok) { setBadField(contactCheck.field); setError(fieldError(contactCheck.field)); return; }
    setBadField(null);
    setBusy(true);
    try {
      if (mode === 'signup') { const r = await signUp(u, password, profile, extras, (contactCheck as { ok: true; contact: Contact }).contact, invite.trim() || undefined); onSignedUp(r.username, r.recoveryCode); }
      else if (mode === 'login') onLoggedIn(await logIn(u, password));
      else { const r = await recover(u, code, password); onSignedUp(r.username, r.recoveryCode); }
    } catch (x) {
      if (x instanceof ApiFailure && x.field && ['fullName', 'email', 'mobile', 'birthDate', 'consent'].includes(x.field)) { setBadField(x.field as ContactField); setError(fieldError(x.field as ContactField)); }
      else setError(x instanceof ApiFailure ? x.message : t('auth.err.generic'));
    } finally { setBusy(false); }
  }

  async function onGoogle(credential: string) {
    if (googleBusy) return;
    setError(null); setGoogleBusy(true);
    try {
      const r = await googleSignIn(credential);
      if ('needsSignup' in r) {
        const fromServer = r.prefill && Object.keys(r.prefill).length ? r.prefill : null;
        setGoogle({ credential, prefill: fromServer ?? decodeCredentialPayload(credential) });
      } else onLoggedIn(r);
    } catch (x) { setError(x instanceof ApiFailure ? x.message : t('auth.err.generic')); }
    finally { setGoogleBusy(false); }
  }

  if (google) return <GoogleFinish credential={google.credential} prefill={google.prefill} profile={profile} extras={extras}
    onSignedUp={onSignedUp} onCancel={() => setGoogle(null)} />;

  const title = t(`auth.h.${mode}`);
  const lead = t(`auth.lead.${mode}`);
  return (
    <form className="stack" style={{ gap: 14 }} onSubmit={submit} noValidate>
      <div className="stack" style={{ gap: 4 }}>
        {demo && <p className="chip small" style={{ alignSelf: 'flex-start' }}>Demo: sample student Kasun Perera (placeholder details)</p>}
        <h1 className="screen-title">{title}</h1>
        <p className="subtitle">{lead}</p>
      </div>
      {mode !== 'recover' && googleAvailable() && !demo && (
        <GoogleSection text={mode === 'signup' ? 'signup_with' : 'signin_with'} busy={googleBusy} onCredential={c => void onGoogle(c)} />)}
      <div className="card stack" style={{ gap: 14 }}>
        <UsernameField value={username} onChange={setUsername} invalid={tried && !USERNAME_RE.test(u)} help={mode === 'signup'} />
        {mode === 'recover' && (
          <label className="field">
            <span>{t('auth.code')}</span>
            <input className="input mono" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX-XXXX"
              autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={19} />
          </label>)}
        <PasswordField label={mode === 'recover' ? t('auth.newPassword') : t('auth.password')} value={password} onChange={setPassword}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'} invalid={tried && !!problem && password.length < PASSWORD_MIN} />
        {mode !== 'login' && <PasswordField label={t('auth.again')} value={confirm} onChange={setConfirm} autoComplete="new-password"
          invalid={tried && password !== confirm} />}
        {mode === 'signup' && <ContactFields value={contact} onChange={setContact} consent={consent} setConsent={setConsent} bad={badField} />}
        {mode === 'signup' && <InviteField value={invite} onChange={setInvite} />}
      </div>
      {tried && problem && <p className="error-text" role="alert">{problem}</p>}
      {error && <div className="alert error" role="alert"><TriangleAlert size={20} aria-hidden="true" />{error}</div>}
      <button className="btn filled block" type="submit" disabled={busy}>
        {busy ? t('auth.busy') : t(`auth.btn.${mode}`)}</button>
      <p className="helper" style={{ textAlign: 'center' }}><ShieldCheck size={14} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 4 }} />
        {t('auth.scrambled')}</p>
      <div className="stack" style={{ gap: 0, alignItems: 'center' }}>
        {mode !== 'login' && <button type="button" className="btn text" onClick={() => go('/login')}>{t('auth.toLogin')}</button>}
        {mode === 'login' && <button type="button" className="btn text" onClick={() => go('/signup')}>{t('auth.toSignup')}</button>}
        {mode === 'login' && <button type="button" className="btn text" onClick={() => go('/recover')}>{t('auth.forgot')}</button>}
      </div>
    </form>
  );
}

export function RecoveryCodeScreen({ username, code, onDone }: { username: string; code: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(`NowWhat recovery code for ${username}: ${code}`); setCopied(true); } catch { /* clipboard blocked */ }
  };
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="stack" style={{ gap: 4 }}>
        <h1 className="screen-title">{t('rc.h')}</h1>
        <p className="subtitle"><Rich text={t('rc.sub', { u: username })} /></p>
      </div>
      <motion.div className="card code-card" initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
        <KeyRound size={22} aria-hidden="true" />
        <span className="code mono" aria-label={`Recovery code ${code.split('').join(' ')}`}>{code}</span>
        <button className="btn tonal" type="button" onClick={copy}>{copied ? <><Check size={18} aria-hidden="true" />{t('rc.copied')}</> : <><Copy size={18} aria-hidden="true" />{t('rc.copy')}</>}</button>
      </motion.div>
      <div className="alert warn"><TriangleAlert size={20} aria-hidden="true" />{t('rc.warn')}</div>
      <label className="check-row">
        <input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} />
        <span>{t('rc.saved')}</span>
      </label>
      <button className="btn filled block" disabled={!saved} onClick={onDone}>{t('welcome.continue')}</button>
    </div>
  );
}
