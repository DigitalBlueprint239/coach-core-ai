// src/components/OnboardingModal.tsx
import React, { useEffect, useId, useRef, useState } from 'react';

// Every step describes something that works today. Features that are not built are named once, as not built.
// src/components/__tests__/OnboardingModal.test.tsx fails if this copy starts promising them again.
const ONBOARDING_STEPS = [
  {
    title: 'Welcome to Coach Core AI',
    description: 'Plan practice and draw plays for your football team. Take a quick tour or close it to sign in.',
    illustration: '🏆'
  },
  {
    title: 'Your team',
    description: 'To create a team, verify your email and ask your program administrator for coach approval. Only the team owner can open its plays and practice plans.',
    illustration: '👥'
  },
  {
    title: 'Practice Planner',
    description: 'Choose a team you own in Teams. Open Practice Plans to write and save a practice for that team.',
    illustration: '📋'
  },
  {
    title: 'Smart Playbook',
    description: 'Lay out a play on the field. Check the save status before leaving the editor.',
    illustration: '🏈'
  },
  {
    title: 'Not available yet',
    description: 'AI advice, analytics, sharing plays with other coaches or players, and full offline use are not built yet.',
    illustration: '🚧'
  },
  {
    title: 'Ready to get started?',
    description: 'Sign in and open Teams to choose your team or set one up.',
    illustration: '🚀'
  }
];

interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
  /** Accepted for compatibility; there is no demo mode, so nothing offers it. */
  onDemoMode?: () => void;
  onComplete?: () => void;
  className?: string;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ open, ...props }) =>
  open ? <Tour {...props} /> : null;

const Tour: React.FC<Omit<OnboardingModalProps, 'open'>> = ({
  onClose,
  onComplete,
  className = ''
}) => {
  const [step, setStep] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
    return () => element.close?.();
  }, []);

  const handleNext = () => {
    if (step < ONBOARDING_STEPS.length - 1) {
      setStep(step + 1);
    } else {
      onComplete?.();
      onClose();
    }
  };

  const handleBack = () => {
    if (step > 0) setStep(step - 1);
  };

  const { title, description, illustration } = ONBOARDING_STEPS[step];

  return (
    <dialog ref={dialog} className={`onboarding-modal ${className}`} onCancel={onClose}
      aria-labelledby={titleId} aria-describedby={descriptionId}>
        <div aria-live="polite" aria-atomic="true">
          <div className="onboarding-illustration" aria-hidden="true">{illustration}</div>
          <p>Step {step + 1} of {ONBOARDING_STEPS.length}</p>
          <h2 id={titleId} className="onboarding-title">{title}</h2>
          <p id={descriptionId} className="onboarding-description">{description}</p>
        </div>

        <div className="onboarding-actions">
          <button
            type="button"
            className="onboarding-btn primary"
            onClick={handleNext}
          >
            {step === ONBOARDING_STEPS.length - 1 ? 'Start using Coach Core' : 'Next'}
          </button>
          {step > 0 && (
            <button
              type="button"
              className="onboarding-btn secondary"
              onClick={handleBack}
            >
              Back
            </button>
          )}
        </div>
        <button type="button" className="onboarding-close" onClick={onClose} aria-label="Close onboarding">×</button>
      <style>{`
        .onboarding-modal::backdrop {
          background: rgba(0,0,0,0.5);
        }
        .onboarding-modal {
          margin: auto;
          border: 0;
          color: #123b6d;
          background: white;
          border-radius: 16px;
          box-shadow: 0 8px 32px rgba(0,0,0,0.18);
          padding: 2rem 2.5rem;
          max-width: 400px;
          width: calc(100% - 2rem);
          max-height: 90dvh;
          overflow-y: auto;
          text-align: center;
        }
        .onboarding-illustration {
          font-size: 3rem;
          margin-bottom: 1rem;
        }
        .onboarding-title {
          font-size: 1.5rem;
          font-weight: 700;
          margin-bottom: 0.5rem;
        }
        .onboarding-description {
          font-size: 1rem;
          color: #555;
          margin-bottom: 2rem;
        }
        .onboarding-actions {
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
          margin-bottom: 1rem;
        }
        .onboarding-btn {
          padding: 0.75rem 1.5rem;
          border-radius: 8px;
          border: none;
          font-size: 1rem;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.2s;
        }
        .onboarding-btn.primary {
          background: #123b6d;
          color: white;
        }
        .onboarding-btn.secondary {
          background: #f3f4f6;
          color: #374151;
        }
        .onboarding-close {
          position: absolute;
          top: 16px;
          right: 16px;
          background: none;
          border: none;
          font-size: 1.5rem;
          min-width: 44px;
          min-height: 44px;
          color: #374151;
          cursor: pointer;
        }
        .onboarding-close:hover {
          color: #0084ff;
        }
        @media (max-width: 480px) {
          .onboarding-modal {
            padding: 1.25rem 0.5rem;
            max-width: 95vw;
          }
        }
      `}</style>
    </dialog>
  );
};
