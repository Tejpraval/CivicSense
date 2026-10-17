import React from 'react';
import { useLocation } from 'react-router-dom';
import MobileOtpVerification from '../components/auth/MobileOtpVerification';

export default function VerifyOtp() {
  const location = useLocation();
  const initialMobile = location.state?.mobileNumber || '';
  const initialOtpDelivered = location.state?.otpDelivered !== false;
  const initialDevOtpCode = location.state?.devOtpCode || null;
  const initialIsDevMode = Boolean(location.state?.isDevMode);

  return (
    <div className="container" style={{ padding: '3rem 1rem', maxWidth: '600px' }}>
      <MobileOtpVerification
        identifier={initialMobile}
        purpose="worker_verification"
        initialOtpDelivered={initialOtpDelivered}
        initialDevOtpCode={initialDevOtpCode}
        initialIsDevMode={initialIsDevMode}
        allowChangeIdentifier={true}
      />
    </div>
  );
}
