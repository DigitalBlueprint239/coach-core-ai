// Home explains the same controls a coach will see in Practice.
// The Coach all 22 button is a local preview. Only the recipient-named Practice action
// publishes a lesson to a player.
export const PREVIEW_COPY={
  previewButton:(player?:string)=>player?'Preview what '+player+' will see (not sent)':'Preview (not sent)',
  previewStatus:'Preview only. Nothing has been sent to a player.',
  publishButton:(player:string)=>'Approve lesson for '+player,
  publishRule:'In Practice, pick an installed play and choose Run in 3D. Pause at the read or handoff. Choose Prepare lesson, then Add moment to practice. Check the name before you tap “Approve lesson for”.',
} as const;
