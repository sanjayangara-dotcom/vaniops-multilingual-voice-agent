import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Languages, Loader2, Mic, Square, UserPlus, X } from 'lucide-react';
import { AI_CUSTOMER_AVATARS, CustomerAvatar } from './CustomerAvatar';

interface AddCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    phone: string;
    creditLimit: number;
    pendingDue: number;
    preferredLang: string;
    imageUrl?: string;
  }) => Promise<string | null>;
}

interface VoiceExtractResponse {
  isUnclear?: boolean;
  clarificationMessage?: string;
  spokenTranscript?: string;
  translatedEnglish?: string;
  error?: string;
  extracted?: {
    name?: string;
    phone?: string;
    preferredLang?: string;
    creditLimit?: number | null;
    pendingDue?: number;
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 180;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

export function AddCustomerModal({ isOpen, onClose, onSubmit }: AddCustomerModalProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [creditLimit, setCreditLimit] = useState('5000');
  const [pendingDue, setPendingDue] = useState('0');
  const [preferredLang, setPreferredLang] = useState('Telugu/English');
  const [imageUrl, setImageUrl] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [autoSubmitVoice, setAutoSubmitVoice] = useState(false);
  const [voiceTranslation, setVoiceTranslation] = useState<{
    spoken: string;
    translated: string;
    unclearMessage?: string;
  } | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const stopMicTracks = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopMicTracks();
      setIsRecording(false);
      setIsTranslating(false);
    }
    return () => {
      stopMicTracks();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const trimmedName = name.trim();
  const phoneDigits = phone.trim().replace(/\D/g, '');
  const hasLimit = creditLimit.trim() !== '';
  const parsedLimit = Number(creditLimit);
  const hasDue = pendingDue.trim() !== '';
  const parsedDue = Number(pendingDue);

  const isFormComplete =
    trimmedName.length >= 2 &&
    phoneDigits.length >= 10 &&
    preferredLang.trim().length > 0 &&
    hasLimit &&
    Number.isFinite(parsedLimit) &&
    parsedLimit >= 0 &&
    hasDue &&
    Number.isFinite(parsedDue) &&
    parsedDue >= 0;

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setImageUrl(dataUrl);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load profile photo.');
    }
  };

  const handleIntChange = (setter: (v: string) => void) => (val: string) => {
    const cleaned = val.replace(/\D/g, '');
    setter(cleaned);
  };

  const submitCustomer = async (payload: {
    name: string;
    phone: string;
    creditLimit: number;
    pendingDue: number;
    preferredLang: string;
    imageUrl?: string;
  }) => {
    setSubmitting(true);
    const errMsg = await onSubmit(payload);
    setSubmitting(false);

    if (errMsg) {
      setError(errMsg);
      return;
    }

    setName('');
    setPhone('');
    setCreditLimit('5000');
    setPendingDue('0');
    setImageUrl(undefined);
    setVoiceTranslation(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isFormComplete) {
      setError(
        'Please fill in all customer details (name, 10-digit phone, language, credit limit, and opening due).'
      );
      return;
    }

    await submitCustomer({
      name: trimmedName,
      phone: phone.trim(),
      creditLimit: parsedLimit,
      pendingDue: parsedDue,
      preferredLang: preferredLang.trim(),
      imageUrl,
    });
  };

  const startVoiceRecording = async () => {
    setError(null);
    setVoiceTranslation(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stopMicTracks();
        setIsRecording(false);
        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];

        if (blob.size < 200) {
          setError('No voice audio captured. Please speak clearly and try again.');
          return;
        }

        setIsTranslating(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch('/api/customers/voice-extract', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64, mimeType: mime }),
          });
          const data = (await res.json()) as VoiceExtractResponse;
          if (!res.ok || data.error) {
            setError(data.error || 'Could not translate voice recording.');
            return;
          }

          if (data.isUnclear) {
            setVoiceTranslation({
              spoken: data.spokenTranscript || '',
              translated: data.translatedEnglish || '',
              unclearMessage:
                data.clarificationMessage ||
                'Sorry, I could not understand that clearly. Could you please speak again or rephrase slowly?',
            });
            return;
          }

          const ext = data.extracted ?? {};
          const nextName = ext.name ? ext.name.trim() : name;
          const nextPhone = ext.phone ? ext.phone.trim() : phone;
          const nextLang = ext.preferredLang || preferredLang;
          const nextLimit =
            typeof ext.creditLimit === 'number' && ext.creditLimit >= 0
              ? String(ext.creditLimit)
              : creditLimit;
          const nextDue =
            typeof ext.pendingDue === 'number' && ext.pendingDue >= 0
              ? String(ext.pendingDue)
              : pendingDue;

          setName(nextName);
          setPhone(nextPhone);
          setPreferredLang(nextLang);
          setCreditLimit(nextLimit);
          setPendingDue(nextDue);
          setVoiceTranslation({
            spoken: data.spokenTranscript || '',
            translated: data.translatedEnglish || '',
          });

          const readyToAutoSave =
            autoSubmitVoice &&
            nextName.trim().length >= 2 &&
            nextPhone.replace(/\D/g, '').length >= 10 &&
            nextLang.trim().length > 0 &&
            nextLimit.trim() !== '' &&
            Number.isFinite(Number(nextLimit)) &&
            Number(nextLimit) >= 0 &&
            nextDue.trim() !== '' &&
            Number.isFinite(Number(nextDue)) &&
            Number(nextDue) >= 0;

          if (readyToAutoSave) {
            await submitCustomer({
              name: nextName.trim(),
              phone: nextPhone.trim(),
              creditLimit: Number(nextLimit),
              pendingDue: Number(nextDue),
              preferredLang: nextLang.trim(),
              imageUrl,
            });
          }
        } catch {
          setError('Network error while translating voice input.');
        } finally {
          setIsTranslating(false);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      stopMicTracks();
      setIsRecording(false);
      setError('Microphone permission denied. Please allow microphone access to use voice translation.');
    }
  };

  const stopVoiceRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F3A]/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-cust-title"
    >
      <div className="w-full max-w-md max-h-[92vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#0B1F3A] text-white shrink-0">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#1A73E8]" />
            <h3 id="add-cust-title" className="text-sm font-semibold">
              Add Customer Khata Account
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {/* Voice Translation Auto-Fill Bar */}
          <div className="p-3.5 rounded-xl border border-[#1A73E8]/30 bg-[#1A73E8]/[0.04] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#0B1F3A]">
                <Languages className="w-4 h-4 text-[#1A73E8]" />
                <span>Add by Voice Translation (Telugu / Hindi / English)</span>
              </div>
            </div>

            <p className="text-[11px] text-slate-600 leading-relaxed">
              Speak naturally, e.g. &ldquo;Kotha customer Sanjay add cheyi, phone 9848099112, limit 5000, due 0&rdquo;. Gemini translates and fills all fields automatically.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {isRecording ? (
                <button
                  type="button"
                  onClick={stopVoiceRecording}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#DB4437] text-white font-semibold hover:bg-[#c5392d] transition-colors cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop &amp; Translate</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isTranslating || submitting}
                  onClick={() => void startVoiceRecording()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1A73E8] text-white font-semibold hover:bg-[#155ec2] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isTranslating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Translating voice...</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" />
                      <span>Speak Customer Details</span>
                    </>
                  )}
                </button>
              )}

              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSubmitVoice}
                  onChange={(e) => setAutoSubmitVoice(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Auto-add if complete</span>
              </label>
            </div>

            {voiceTranslation && (
              <div
                className={`p-2.5 rounded-lg border space-y-1 text-[11px] ${
                  voiceTranslation.unclearMessage
                    ? 'bg-[#F4B400]/10 border-[#F4B400]/50'
                    : 'bg-white border-slate-200'
                }`}
              >
                {voiceTranslation.unclearMessage && (
                  <div className="font-medium text-[#78350F]">
                    {voiceTranslation.unclearMessage}
                  </div>
                )}
                {voiceTranslation.spoken && (
                  <div className="text-slate-600">
                    <span className="font-semibold text-[#0B1F3A]">Heard:</span>{' '}
                    {voiceTranslation.spoken}
                  </div>
                )}
                {voiceTranslation.translated && (
                  <div className="text-[#0F9D58]">
                    <span className="font-semibold">Translated:</span>{' '}
                    {voiceTranslation.translated}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 leading-relaxed">
            A unique <span className="font-mono font-semibold text-[#1A73E8]">Customer ID</span> (e.g.{' '}
            <span className="font-mono font-semibold text-[#0B1F3A]">CUST-104</span>) is auto-assigned. All fields marked <span className="text-[#DB4437] font-semibold">*</span> are required.
          </div>

          {/* Customer Name + Optional Profile Photo / AI Avatar */}
          <div className="space-y-2.5">
            <div className="flex items-end gap-3">
              <CustomerAvatar
                name={name || 'New Customer'}
                imageUrl={imageUrl}
                size="lg"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="cust-name" className="font-semibold text-[#0B1F3A]">
                    Customer / Party Name <span className="text-[#DB4437]">*</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1A73E8] hover:underline cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{imageUrl ? 'Change photo' : 'Upload photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoPick}
                        className="sr-only"
                      />
                    </label>
                    {imageUrl && (
                      <button
                        type="button"
                        onClick={() => setImageUrl(undefined)}
                        className="text-[11px] font-medium text-slate-500 hover:text-[#DB4437] cursor-pointer"
                      >
                        Reset AI
                      </button>
                    )}
                  </div>
                </div>
                <input
                  id="cust-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Suresh Kirana or Priya Medicals"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pl-[68px]">
              <span className="text-[11px] text-slate-500 mr-0.5">AI Avatars:</span>
              {AI_CUSTOMER_AVATARS.map((preset) => {
                const isSelected = imageUrl === preset.src;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setImageUrl(preset.src)}
                    title={`Select AI avatar: ${preset.label}`}
                    aria-label={`Select AI avatar: ${preset.label}`}
                    className={`w-7 h-7 rounded-full overflow-hidden border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#1A73E8] ring-2 ring-[#1A73E8]/30'
                        : 'border-slate-200 hover:border-[#1A73E8]'
                    }`}
                  >
                    <img
                      src={preset.src}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cust-phone" className="block font-semibold text-[#0B1F3A] mb-1">
                Phone Number (10 digits) <span className="text-[#DB4437]">*</span>
              </label>
              <input
                id="cust-phone"
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91-98480-00112"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
              />
            </div>

            <div>
              <label htmlFor="cust-lang" className="block font-semibold text-[#0B1F3A] mb-1">
                Preferred Language <span className="text-[#DB4437]">*</span>
              </label>
              <select
                id="cust-lang"
                required
                value={preferredLang}
                onChange={(e) => setPreferredLang(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-[#0B1F3A] bg-white focus:outline-none focus:border-[#1A73E8]"
              >
                <option value="Telugu/English">Telugu/English</option>
                <option value="Hindi/English">Hindi/English</option>
                <option value="English">English</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cust-limit" className="block font-semibold text-[#0B1F3A] mb-1">
                Credit Limit (₹) <span className="text-[#DB4437]">*</span>
              </label>
              <input
                id="cust-limit"
                type="text"
                inputMode="numeric"
                required
                value={creditLimit}
                onChange={(e) => handleIntChange(setCreditLimit)(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
              />
            </div>

            <div>
              <label htmlFor="cust-due" className="block font-semibold text-[#0B1F3A] mb-1">
                Opening Pending Due (₹) <span className="text-[#DB4437]">*</span>
              </label>
              <input
                id="cust-due"
                type="text"
                inputMode="numeric"
                required
                value={pendingDue}
                onChange={(e) => handleIntChange(setPendingDue)(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#1A73E8]"
              />
            </div>
          </div>

          {!isFormComplete && (
            <div className="text-[11px] text-slate-500">
              Fill in customer name, 10-digit phone number, language, credit limit, and opening due to enable{' '}
              <span className="font-semibold text-[#0B1F3A]">Add to Khata</span>.
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-lg border border-[#DB4437]/40 bg-[#DB4437]/5 text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isFormComplete || submitting || isRecording || isTranslating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1A73E8] text-white font-semibold hover:bg-[#155ec2] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{submitting ? 'Adding...' : 'Add to Khata'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
