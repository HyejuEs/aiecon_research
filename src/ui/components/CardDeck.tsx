/** A face-down stack of cards with a red top card, shown before drawing. */
export function CardDeck() {
  return (
    <div className="card-deck" aria-hidden="true">
      <div className="card-deck__back card-deck__back--far" />
      <div className="card-deck__back card-deck__back--near" />
      <div className="card-deck__front">?</div>
    </div>
  );
}
