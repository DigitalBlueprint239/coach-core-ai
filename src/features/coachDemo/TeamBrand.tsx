import React from 'react';

// Keep the route inside Coach Core's C.
export function TeamBrand(){
  return <div className="team-brand">
    <svg className="core-route" aria-hidden="true" viewBox="0 0 44 44" fill="none">
      <path d="M40 11 32 3H14L3 14v16l11 11h18l8-8M32 16l-5-5h-9l-7 7v8l7 7h9l5-5" stroke="currentColor" strokeWidth="4.3"/>
      <path d="M20 22H39m-5-5 5 5-5 5" stroke="#5CE0D8" strokeWidth="3.2"/>
      <circle cx="20" cy="22" r="3.5" fill="#E87A2F"/>
    </svg>
    <div>
      <div className="core-name">Coach Core <em>AI</em></div>
      <div className="core-credit">Presented by <span>Digital Blueprint AI</span></div>
    </div>
  </div>;
}
