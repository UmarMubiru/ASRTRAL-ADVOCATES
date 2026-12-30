import Image from 'next/image';
import type { ReactNode } from 'react';

const logo = '/images/astral-logo-white.png';
const darkLogo = '/images/astral-logo-navy.png';

export function AuthScene({ children }: { children: ReactNode }) {
  return <main className="astral-auth">
    <div className="astral-auth-stage">
      <div className="astral-auth-art" aria-hidden="true"/>
      <svg className="astral-auth-curve" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="auth-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe199"/><stop offset=".48" stopColor="#e5a421"/><stop offset="1" stopColor="#a86c0c"/>
          </linearGradient>
          <linearGradient id="auth-light" x1="0" y1="0" x2=".8" y2="1">
            <stop offset="0" stopColor="#fafbff"/><stop offset="1" stopColor="#e7edfb"/>
          </linearGradient>
        </defs>
        <path fill="url(#auth-gold)" d="M650 0 C545 145 529 334 495 515 C455 741 420 864 323 980 L1000 980 L1000 0 Z"/>
        <path fill="#082453" d="M663 0 C554 149 545 339 506 520 C468 742 430 883 343 980 L1000 980 L1000 0 Z"/>
        <path fill="url(#auth-light)" d="M710 0 C565 116 525 261 508 467 C477 692 464 838 359 980 C605 980 847 971 1000 865 L1000 0 Z"/>
        <path fill="url(#auth-gold)" d="M359 980 C605 980 847 971 1000 865 L1000 887 C830 984 595 998 359 992 Z"/>
        <path fill="#082453" d="M359 992 C595 998 830 984 1000 887 L1000 1000 L359 1000 Z"/>
      </svg>
      <div className="astral-auth-brand">
        <Image src={logo} alt="ASTRAL Advocates — Legal. Tax. Innovation." width={1720} height={592} unoptimized priority/>
        <p>Justice. Integrity. <span>Results.</span></p>
        <i aria-hidden="true"/>
      </div>
      <div className="astral-auth-watermark" aria-hidden="true">
        <svg viewBox="0 0 160 180" fill="none">
          <path d="M80 18v140M48 165h64M57 157h46M19 50c25 2 43-19 61-19s37 21 61 19M30 52 10 107h40L30 52Zm100 0-20 55h40l-20-55Z" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M9 108c4 20 38 20 42 0m58 0c4 20 38 20 42 0" fill="currentColor"/>
          <circle cx="80" cy="15" r="11" fill="currentColor"/>
        </svg>
      </div>
      <div className="astral-auth-content">
        <div className="astral-auth-form-logo"><Image src={darkLogo} alt="ASTRAL Advocates" width={1720} height={592} unoptimized/></div>
        {children}
      </div>
    </div>
    <footer className="astral-auth-footer">© 2026 Astral Advocates. All rights reserved.</footer>
  </main>;
}
