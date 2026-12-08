import { Penny } from './Penny';

/**
 * A big, unmissable message about whether the instructor has opened the next round yet.
 * While it is closed it pulses; once it opens it turns green and says to go on.
 */
export function WaitNotice({ open, waitingText, openText }: { open: boolean; waitingText: string; openText: string }) {
  return (
    <div className={open ? 'wait-notice wait-notice--open' : 'wait-notice'} role="status">
      <Penny size={44} mood={open ? 'wow' : 'happy'} />
      <p className="wait-notice__text">{open ? openText : waitingText}</p>
    </div>
  );
}
