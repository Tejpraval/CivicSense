process.env.VITE_USE_MOCK_API = 'true';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { authService } from '../src/services/authService.js';

describe('Phase C — Frontend Development OTP Mode & Demo Banner Test Suite', () => {
  describe('1. UI Text Generation & Banner Visibility Logic', () => {
    // Mirror of MobileOtpVerification presentation logic
    const getVerificationNoticeState = ({ isDevMode, devOtpCode, otpDelivered }) => {
      const showDevBanner = Boolean(isDevMode && devOtpCode);
      const showSmsUnavailableWarning = Boolean(!otpDelivered && !isDevMode);

      const devBannerText = showDevBanner
        ? {
            title: 'DEMO / DEVELOPMENT VERIFICATION ACTIVE',
            notice: 'Live SMS delivery is disabled in this environment. No SMS was sent. Use this simulated verification code to complete verification:',
            code: devOtpCode,
            action: 'Auto-fill Code'
          }
        : null;

      const getSubtitle = (mobile) => {
        if (isDevMode) {
          return `Development Mode: Enter the simulated 6-digit code for ${mobile} (no SMS was sent)`;
        }
        if (mobile) {
          return `Enter the 6-digit verification code sent to ${mobile}`;
        }
        return 'Enter your registered mobile number and verification code';
      };

      return {
        showDevBanner,
        showSmsUnavailableWarning,
        devBannerText,
        getSubtitle
      };
    };

    it('should display prominent DEMO banner and explicitly state no SMS was sent when isDevMode is active', () => {
      const state = getVerificationNoticeState({
        isDevMode: true,
        devOtpCode: '749201',
        otpDelivered: true
      });

      assert.equal(state.showDevBanner, true);
      assert.equal(state.showSmsUnavailableWarning, false);
      assert.equal(state.devBannerText.title, 'DEMO / DEVELOPMENT VERIFICATION ACTIVE');
      assert.match(state.devBannerText.notice, /No SMS was sent/i);
      assert.match(state.devBannerText.notice, /Live SMS delivery is disabled/i);
      assert.equal(state.devBannerText.code, '749201');
      assert.equal(state.devBannerText.action, 'Auto-fill Code');

      const subtitle = state.getSubtitle('+15551234567');
      assert.match(subtitle, /no SMS was sent/i);
      assert.doesNotMatch(subtitle, /sent to \+15551234567$/);
    });

    it('should display truthful SMS unavailable warning and suppress demo banner when isDevMode is false', () => {
      const state = getVerificationNoticeState({
        isDevMode: false,
        devOtpCode: null,
        otpDelivered: false
      });

      assert.equal(state.showDevBanner, false);
      assert.equal(state.showSmsUnavailableWarning, true);
      assert.equal(state.devBannerText, null);

      const subtitle = state.getSubtitle('+15551234567');
      assert.match(subtitle, /sent to \+15551234567/i);
    });

    it('should verify auto-fill logic updates the OTP input state cleanly', () => {
      let currentOtpCode = '';
      const handleAutoFill = (devCode) => {
        currentOtpCode = devCode;
      };

      handleAutoFill('839104');
      assert.equal(currentOtpCode, '839104');
    });
  });

  describe('2. Service Contract & Dynamic Mock OTP Verification', () => {
    it('should receive dynamic simulated OTP from registerWorker and verify successfully', async () => {
      const mobile = `+166${Math.floor(Math.random() * 90000000)}`;

      // 1. Submit application
      const regRes = await authService.registerWorker({
        name: 'Demo Technician',
        email: `tech.${Date.now()}@example.com`,
        password: 'Password123',
        mobileNumber: mobile,
        department: 'Electrical & Street Lighting'
      });

      assert.equal(regRes.success, true);
      assert.equal(regRes.data.isDevMode, true);
      assert.ok(regRes.data.devOtpCode);
      assert.match(regRes.data.devOtpCode, /^\d{6}$/);
      assert.match(regRes.message, /no SMS was sent/i);

      // 2. Verify with the returned dev code
      const verifyRes = await authService.verifyOtp({
        identifier: mobile,
        otp: regRes.data.devOtpCode,
        purpose: 'worker_verification'
      });

      assert.equal(verifyRes.success, true);
      assert.equal(verifyRes.message, 'Verification successful');
    });

    it('should receive refreshed devOtpCode when resending OTP in mock mode', async () => {
      const mobile = `+177${Math.floor(Math.random() * 90000000)}`;

      const resendRes = await authService.sendOtp({
        identifier: mobile,
        purpose: 'worker_verification'
      });

      assert.equal(resendRes.success, true);
      assert.equal(resendRes.isDevMode, true);
      assert.ok(resendRes.devOtpCode);
      assert.match(resendRes.devOtpCode, /^\d{6}$/);
      assert.match(resendRes.message, /development testing/i);
    });
  });
});
