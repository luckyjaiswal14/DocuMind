import React, { useState } from 'react';
import {
  X,
  Lock,
  Mail,
  User,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  LogIn,
  UserPlus,
  Chrome,
  ArrowLeft
} from 'lucide-react';
import { api } from '../../services/api';
import { UserProfile } from '../../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: UserProfile) => void;
  initialMode?: 'signin' | 'signup';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'signin',
}) => {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [socialLoadingProvider, setSocialLoadingProvider] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!email || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'forgot') {
      setIsLoading(true);
      try {
        await api.resetPassword(email.trim());
        setSuccessMessage('If an account exists, a password reset link has been sent to this email.');
      } catch (err: any) {
        setError(err?.message || 'Failed to send reset email.');
      } finally {
        setIsLoading(false);
      }
      return;
    }

    if (mode === 'signup') {
      if (!name.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    if (!password || password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setIsLoading(true);

    try {
      if (mode === 'signup') {
        const res = await api.signup(email.trim(), password, name.trim());
        setSuccessMessage('Account created! Please verify your email if required.');
        setTimeout(() => {
          if (res.user) {
            onSuccess(res.user);
            onClose();
          } else {
            setMode('signin');
          }
        }, 1500);
      } else {
        const res = await api.login(email.trim(), password);
        setSuccessMessage('Signed in successfully!');
        setTimeout(() => {
          onSuccess(res.user);
          onClose();
        }, 600);
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSocialSignIn = async (provider: 'google') => {
    setError(null);
    setSuccessMessage(null);
    setSocialLoadingProvider(provider);

    try {
      setSuccessMessage(`Redirecting to ${provider}...`);
      await api.socialLogin(provider);
    } catch (err: any) {
      setError(err?.message || `Failed to sign in with ${provider}.`);
      setSocialLoadingProvider(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-md rounded-2xl bg-[#0d0d0d] border border-white/15 shadow-2xl shadow-black overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-[#080808]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-[#F27D26] flex items-center justify-center text-black font-black text-xs shadow-sm">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-bold text-sm tracking-wider uppercase text-white">
                {mode === 'signin' ? 'Sign In to DocuMind' : mode === 'signup' ? 'Create DocuMind Account' : 'Reset Password'}
              </h3>
              <p className="text-[10px] text-white/40 font-body">
                {mode === 'forgot' ? 'Enter your email to receive a reset link' : 'Select your preferred authentication method'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Status Messages */}
          {error && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="leading-snug">{error}</div>
            </div>
          )}

          {successMessage && (
            <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="leading-snug">{successMessage}</div>
            </div>
          )}

          {mode !== 'forgot' && (
            <>
              {/* Social Sign-In Methods (Only Google) */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => handleSocialSignIn('google')}
                  disabled={isLoading || socialLoadingProvider !== null}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#141414] hover:bg-[#1f1f1f] border border-white/15 text-white text-xs font-semibold flex items-center justify-center gap-3 transition-all hover:border-white/30 disabled:opacity-50 cursor-pointer group"
                >
                  <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center group-hover:bg-white/20 transition-colors">
                    <Chrome className="w-3.5 h-3.5 text-[#F27D26]" />
                  </div>
                  <span className="text-[11px] tracking-wide">
                    {socialLoadingProvider === 'google' ? 'Connecting to Google...' : 'Continue with Google'}
                  </span>
                </button>
              </div>

              {/* Divider */}
              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-white/10" />
                <span className="flex-shrink mx-3 text-[9px] font-mono text-white/40 uppercase tracking-widest">
                  or continue with email
                </span>
                <div className="flex-grow border-t border-white/10" />
              </div>

              {/* Mode Switcher */}
              <div className="grid grid-cols-2 p-1 bg-[#141414] rounded-xl border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                  }}
                  className={`py-1.5 text-xs font-bold uppercase tracking-wider rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                    mode === 'signin'
                      ? 'bg-white text-black shadow-md'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                  }}
                  className={`py-1.5 text-xs font-bold uppercase tracking-wider rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                    mode === 'signup'
                      ? 'bg-white text-black shadow-md'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Create Account</span>
                </button>
              </div>
            </>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label className="block text-[10px] font-bold text-white/60 uppercase tracking-widest mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-white/40 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Lucky Jaiswal"
                    className="w-full bg-[#141414] border border-white/15 focus:border-[#F27D26] rounded-xl pl-9 pr-3.5 py-2.5 text-xs text-white placeholder-white/25 outline-none transition-colors"
                    required={mode === 'signup'}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold text-white/60 uppercase tracking-widest mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-white/40 absolute left-3 top-3" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full bg-[#141414] border border-white/15 focus:border-[#F27D26] rounded-xl pl-9 pr-3.5 py-2.5 text-xs text-white placeholder-white/25 outline-none transition-colors"
                  required
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[10px] font-bold text-white/60 uppercase tracking-widest">
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => setMode('forgot')}
                        className="text-[10px] text-white/40 hover:text-white transition-colors"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-white/40 absolute left-3 top-3" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-[#141414] border border-white/15 focus:border-[#F27D26] rounded-xl pl-9 pr-3.5 py-2.5 text-xs text-white placeholder-white/25 outline-none transition-colors"
                      required
                    />
                  </div>
                </div>

                {mode === 'signup' && (
                  <div>
                    <label className="block text-[10px] font-bold text-white/60 uppercase tracking-widest mb-1.5">
                      Confirm Password
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-white/40 absolute left-3 top-3" />
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-[#141414] border border-white/15 focus:border-[#F27D26] rounded-xl pl-9 pr-3.5 py-2.5 text-xs text-white placeholder-white/25 outline-none transition-colors"
                        required={mode === 'signup'}
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={isLoading || socialLoadingProvider !== null}
              className="w-full py-2.5 rounded-xl bg-[#F27D26] hover:bg-[#ff8e38] text-black font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-[#F27D26]/20 transition-all disabled:opacity-50 cursor-pointer pt-2"
            >
              {isLoading ? (
                <span className="animate-pulse">Processing...</span>
              ) : (
                <>
                  <span>
                    {mode === 'signin' 
                      ? 'Sign In with Email' 
                      : mode === 'signup' 
                      ? 'Create Account' 
                      : 'Send Reset Link'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
            
            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => setMode('signin')}
                className="w-full flex items-center justify-center gap-1.5 mt-4 text-[10px] text-white/40 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-3 h-3" />
                Back to Sign In
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
