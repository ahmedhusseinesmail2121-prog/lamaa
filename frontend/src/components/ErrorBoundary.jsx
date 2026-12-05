import { Component } from 'react';

/** Catches render errors so one broken page doesn't blank the whole app. */
export default class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error(error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="container section"><div className="empty empty-error">
      <h3>حصلت مشكلة غير متوقعة</h3>
      <p>جرّب تعمل تحديث للصفحة. لو المشكلة استمرت كلّم الدعم.</p>
      <button className="btn btn-primary" onClick={() => window.location.assign('/')}>الرئيسية</button>
    </div></div>;
  }
}
