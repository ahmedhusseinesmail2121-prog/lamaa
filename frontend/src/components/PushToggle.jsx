import { useEffect, useState } from 'react';
import { BellRing, BellOff } from 'lucide-react';
import { useToast } from '../context/AppProviders';
import { disablePush, enablePush, pushState, testPush } from '../lib/push';
import { Spinner, Toggle } from './ui';

/** Lets a signed-in user turn phone/desktop notifications on for this browser. */
export default function PushToggle({ hint = 'هنبلغك بحالة طلبك حتى لو الموقع مقفول.' }) {
  const toast = useToast();
  const [state, setState] = useState('loading');
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushState().then(setState).catch(() => setState('unsupported')); }, []);
  if (state === 'loading') return null;

  const change = async (on) => {
    setBusy(true);
    try {
      if (on) { await enablePush(); await testPush().catch(() => {}); toast.success('الإشعارات اتفعّلت على الجهاز ده'); }
      else { await disablePush(); toast.success('الإشعارات اتقفلت على الجهاز ده'); }
      setState(await pushState());
    } catch (e) { toast.error(e.message || 'مقدرناش نفعّل الإشعارات'); setState(await pushState()); }
    finally { setBusy(false); }
  };

  return <div className="push-toggle panel">
    {state === 'on' ? <BellRing size={20} /> : <BellOff size={20} />}
    <div>
      <b>إشعارات على الجهاز ده</b>
      <small className="muted">{state === 'unsupported' ? 'المتصفح مش بيدعمها. على آيفون ضيف الموقع للشاشة الرئيسية من زرار المشاركة.'
        : state === 'denied' ? 'الإشعارات مقفولة من إعدادات المتصفح. افتحها من علامة القفل جنب العنوان.' : hint}</small>
    </div>
    {busy ? <Spinner /> : state !== 'unsupported' && state !== 'denied' && <Toggle checked={state === 'on'} onChange={change} />}
  </div>;
}
