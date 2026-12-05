import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, SearchX } from 'lucide-react';
import { authApi, errorMessage } from '../../services/api';
import { homeForRole, useAuth } from '../../context/AppProviders';
import { Field, Img, Spinner } from '../../components/ui';
import { PHOTOS, photo } from '../../lib/photos';
import { Brand } from '../../layouts/StoreLayout';
import { isPhone } from '../../lib/format';

/** Sign-in by SMS/WhatsApp code stays hidden until a sending service is configured (set VITE_OTP_ENABLED=true). */
const OTP_ENABLED = import.meta.env.VITE_OTP_ENABLED === 'true';

/**
 * One-click developer accounts, read from .env.development.local so no password lives in the code.
 * Format: label|email|password entries separated by ";". Never included in production builds.
 */
const DEV_ACCOUNTS = import.meta.env.DEV
  ? (import.meta.env.VITE_DEV_ACCOUNTS || '').split(';').map((x) => x.split('|').map((v) => v.trim())).filter((x) => x.length === 3 && x[1] && x[2])
  : [];

function PhoneLogin({ next }) {
  const { loginWithOtp } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => { if (!cooldown) return; const t = setTimeout(() => setCooldown((c) => c - 1), 1000); return () => clearTimeout(t); }, [cooldown]);

  const send = async (e) => {
    e?.preventDefault(); setError('');
    if (!isPhone(phone)) return setError('اكتب رقم موبايل مصري من 11 رقم يبدأ بـ 01.');
    setBusy(true);
    try { const r = await authApi.otpRequest(phone); setInfo(r); setStep('code'); setCooldown(60); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  const verify = async (e) => {
    e.preventDefault(); setError('');
    if (!/^\d{6}$/.test(code.trim())) return setError('الكود 6 أرقام.');
    setBusy(true);
    try {
      const r = await loginWithOtp({ phone, code: code.trim(), fullName: name || null });
      if (r.needsName) { setStep('name'); return; }
      navigate(next && r.user.role === 'Customer' ? next : homeForRole(r.user.role), { replace: true });
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  if (step === 'phone') return <form onSubmit={send} className="auth-form">
    <Field label="رقم الموبايل"><input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" dir="ltr" placeholder="01xxxxxxxxx" autoFocus /></Field>
    {error && <p className="error-box" role="alert">{error}</p>}
    <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy && <Spinner />} ابعت كود الدخول</button>
  </form>;
  return <form onSubmit={verify} className="auth-form">
    <p className="muted">{info?.message} على <b dir="ltr">{phone}</b> <button type="button" className="link-btn" onClick={() => { setStep('phone'); setCode(''); }}>غيّر الرقم</button></p>
    {info?.devCode && <p className="hint-box">بيئة التطوير: الكود هو <b dir="ltr">{info.devCode}</b></p>}
    <Field label="كود الدخول"><input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" dir="ltr" className="otp-input" placeholder="••••••" autoFocus /></Field>
    {step === 'name' && <Field label="اسمك" hint="أول مرة تدخل؟ اكتب اسمك عشان نعملك حساب."><input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" autoFocus /></Field>}
    {error && <p className="error-box" role="alert">{error}</p>}
    <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy && <Spinner />} {step === 'name' ? 'اعمل الحساب وادخل' : 'تأكيد'}</button>
    <button type="button" className="link-btn" disabled={cooldown > 0 || busy} onClick={send}>{cooldown > 0 ? `ابعت الكود تاني بعد ${cooldown} ثانية` : 'ابعت الكود تاني'}</button>
  </form>;
}

export default function AuthPage() {
  const location = useLocation();
  const isRegister = location.pathname === '/register';
  const [params] = useSearchParams();
  const next = params.get('next');
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState(OTP_ENABLED ? 'phone' : 'email');
  const [form, setForm] = useState({ fullName: '', email: '', phoneNumber: '', password: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (isRegister && form.phoneNumber && !isPhone(form.phoneNumber)) return setError('رقم الموبايل غير صحيح.');
    setBusy(true);
    try {
      const user = isRegister ? await register(form) : await login(form.email, form.password);
      navigate(next && user.role === 'Customer' ? next : homeForRole(user.role), { replace: true });
    } catch (err) { setError(errorMessage(err, 'مقدرناش ندخلك. جرّب تاني.')); }
    finally { setBusy(false); }
  };

  return <div className="auth">
    <div className="auth-art" aria-hidden="true">
      <Img src={photo(PHOTOS.auth, 1200)} alt="" />
      <div className="auth-art-copy"><b>مطاعم وصيدليات وأكل بيتي في المنوفية</b><span>اطلب في دقيقة وتابع طلبك لحد ما يوصل.</span></div>
    </div>
    <div className="auth-panel">
      <Brand />
      <h1>{isRegister ? 'اعمل حساب في دقيقة' : 'أهلًا بيك'}</h1>
      <p className="muted">{isRegister ? 'احفظ عناوينك وتابع طلباتك واستخدم عروض أول طلب.' : 'ادخل ببريدك أو رقم موبايلك وكلمة المرور.'}</p>
      {OTP_ENABLED && !isRegister && <div className="seg auth-seg" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'phone'} className={mode === 'phone' ? 'active' : ''} onClick={() => setMode('phone')}>بالموبايل</button>
        <button type="button" role="tab" aria-selected={mode === 'email'} className={mode === 'email' ? 'active' : ''} onClick={() => setMode('email')}>بكلمة المرور</button>
      </div>}
      {!isRegister && mode === 'phone' ? <PhoneLogin next={next} /> : <form onSubmit={submit} className="auth-form">
        {isRegister && <Field label="اسمك"><input value={form.fullName} onChange={set('fullName')} required autoComplete="name" /></Field>}
        <Field label={isRegister ? 'البريد الإلكتروني' : 'البريد أو رقم الموبايل'}><input type={isRegister ? 'email' : 'text'} value={form.email} onChange={set('email')} required autoComplete={isRegister ? 'email' : 'username'} dir="ltr" /></Field>
        {isRegister && <Field label="الموبايل" hint="هنستخدمه للتوصيل، وتقدر تدخل بيه"><input value={form.phoneNumber} onChange={set('phoneNumber')} inputMode="tel" autoComplete="tel" dir="ltr" placeholder="01xxxxxxxxx" /></Field>}
        <Field label="كلمة المرور" hint={isRegister ? '8 حروف على الأقل' : undefined}>
          <div className="input-icon"><input type={show ? 'text' : 'password'} value={form.password} onChange={set('password')} required minLength={isRegister ? 8 : undefined} autoComplete={isRegister ? 'new-password' : 'current-password'} dir="ltr" />
            <button type="button" className="icon-btn" aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setShow((v) => !v)}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
        </Field>
        {!isRegister && <Link to="/forgot-password" className="link forgot-link">نسيت كلمة المرور؟</Link>}
        {error && <p className="error-box" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy && <Spinner />} {isRegister ? 'اعمل الحساب' : 'دخول'}</button>
      </form>}
      <p className="auth-switch">{isRegister ? <>عندك حساب؟ <Link to={`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="link">سجّل دخول</Link></> : <>معندكش حساب؟ <Link to={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`} className="link">اعمل حساب</Link></>}</p>
      {DEV_ACCOUNTS.length > 0 && !isRegister && mode === 'email' && <div className="demo-box"><small>حسابات المطوّر (Development بس)</small>
        <div>{DEV_ACCOUNTS.map(([label, email, password]) => <button key={email} type="button" className="chip" onClick={() => setForm({ ...form, email, password })}>{label}</button>)}</div></div>}
    </div>
  </div>;
}

function AuthShell({ children }) {
  return <div className="auth">
    <div className="auth-art" aria-hidden="true"><Img src={photo(PHOTOS.auth, 1200)} alt="" /></div>
    <div className="auth-panel"><Brand />{children}</div>
  </div>;
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { setDone(await authApi.forgotPassword(email)); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return <AuthShell>
    <h1>نسيت كلمة المرور؟</h1>
    {done ? <>
      <p className="ok-box" role="status">{done.message}</p>
      {done.devResetLink && <p className="hint-box">بيئة التطوير من غير SMTP: <a className="link" href={done.devResetLink}>افتح لينك التغيير</a></p>}
      <Link to="/login" className="btn btn-ghost">رجوع لتسجيل الدخول</Link>
    </> : <>
      <p className="muted">اكتب البريد اللي سجلت بيه، وهنبعتلك لينك تختار منه كلمة مرور جديدة.</p>
      <form onSubmit={submit} className="auth-form">
        <Field label="البريد الإلكتروني"><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" autoComplete="email" /></Field>
        {error && <p className="error-box" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy && <Spinner />} ابعت اللينك</button>
      </form>
      <p className="auth-switch"><Link to="/login" className="link">رجوع لتسجيل الدخول</Link></p>
    </>}
  </AuthShell>;
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const { resetPassword } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const email = params.get('email') || '';
  const token = params.get('token') || '';
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (form.password.length < 8) return setError('كلمة المرور لازم تكون 8 حروف على الأقل.');
    if (form.password !== form.confirm) return setError('كلمتين المرور مش زي بعض.');
    setBusy(true);
    try { const user = await resetPassword({ email, token, newPassword: form.password }); navigate(homeForRole(user.role), { replace: true }); }
    catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  if (!email || !token) return <AuthShell><h1>اللينك ناقص</h1><p className="muted">افتح اللينك من الإيميل تاني أو اطلب لينك جديد.</p><Link to="/forgot-password" className="btn btn-primary">اطلب لينك جديد</Link></AuthShell>;
  return <AuthShell>
    <h1>اختار كلمة مرور جديدة</h1>
    <p className="muted" dir="ltr" style={{ textAlign: 'end' }}>{email}</p>
    <form onSubmit={submit} className="auth-form">
      <Field label="كلمة المرور الجديدة" hint="8 حروف على الأقل"><input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} dir="ltr" autoComplete="new-password" /></Field>
      <Field label="أكّد كلمة المرور"><input type="password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} dir="ltr" autoComplete="new-password" /></Field>
      {error && <p className="error-box" role="alert">{error}</p>}
      <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy && <Spinner />} احفظ وادخل</button>
    </form>
  </AuthShell>;
}

export function NotFoundPage() {
  return <div className="container section"><div className="empty"><div className="empty-icon"><SearchX size={30} strokeWidth={1.6} /></div><h3>الصفحة دي مش موجودة</h3><p>يمكن الرابط اتغير أو اتكتب غلط.</p><Link to="/" className="btn btn-primary">ارجع للرئيسية</Link></div></div>;
}
