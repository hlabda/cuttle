import { assertGameState } from '../../support/helpers';
import { Card } from '../../fixtures/cards';

/**
 * Cards both players have seen stay face up while they sit in a hand or on the deck, so neither
 * player has to remember them. Revealed cards in either hand carry an eye icon.
 */
describe('Revealed cards', () => {
  beforeEach(() => {
    cy.setupGameAsP0();
  });

  it('Shows the card a nine topdecks face up on the deck, then in the opponent\'s hand once drawn', () => {
    cy.loadGameFixture(0, {
      p0Hand: [ Card.NINE_OF_SPADES, Card.TEN_OF_CLUBS ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.SIX_OF_HEARTS ],
      p1Points: [ Card.ACE_OF_DIAMONDS ],
      p1FaceCards: [],
      topCard: Card.TWO_OF_CLUBS,
    });
    cy.get('[data-revealed-top-card]').should('not.exist');

    // Player nines the opponent's ace of diamonds onto the deck
    cy.get('[data-player-hand-card=9-3]').click();
    cy.get('[data-move-choice=targetedOneOff]').click();
    cy.get('[data-opponent-point-card=1-1]').click();
    cy.get('#waiting-for-opponent-counter-scrim').should('be.visible');
    cy.resolveOpponent();

    cy.get('[data-revealed-top-card=1-1]').should('be.visible')
      .find('[data-revealed-icon]')
      .should('exist');

    // Opponent draws it back; it stays face up in their hand
    cy.drawCardOpponent();
    cy.get('[data-revealed-top-card]').should('not.exist');
    assertGameState(0, {
      p0Hand: [ Card.TEN_OF_CLUBS ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.SIX_OF_HEARTS, Card.ACE_OF_DIAMONDS ],
      p1Points: [],
      p1FaceCards: [],
      scrap: [ Card.NINE_OF_SPADES ],
      revealedCards: [ Card.ACE_OF_DIAMONDS ],
    });

    // The reveal is saved with the game, so it survives a reload
    cy.reload();
    cy.get('[data-opponent-hand-card=1-1] [data-revealed-icon]').should('exist');
    cy.get('[data-opponent-hand-card=6-2]').should('not.exist');

    // Once played, the card leaves the hand and is no longer marked
    cy.get('#deck').click();
    cy.playPointsOpponent(Card.ACE_OF_DIAMONDS);
    cy.get('[data-revealed-icon]').should('not.exist');
  });

  it('Marks the card the player picks with a three as revealed in their own hand', () => {
    cy.loadGameFixture(0, {
      p0Hand: [ Card.THREE_OF_CLUBS, Card.ACE_OF_SPADES ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.TEN_OF_DIAMONDS ],
      p1Points: [],
      p1FaceCards: [],
      scrap: [ Card.TEN_OF_HEARTS ],
    });

    cy.get('[data-player-hand-card=3-0]').click();
    cy.get('[data-move-choice=oneOff]').click();
    cy.get('#waiting-for-opponent-counter-scrim').should('be.visible');
    cy.resolveOpponent();

    cy.get('[data-three-dialog-card=10-2]').click();
    cy.get('[data-cy=three-resolve]').click();

    cy.get('[data-player-hand-card=10-2] [data-revealed-icon]').should('exist');
    cy.get('[data-player-hand-card=1-3] [data-revealed-icon]').should('not.exist');
  });

  it('Leaves the card a seven passes over face up on the deck', () => {
    cy.loadGameFixture(0, {
      p0Hand: [ Card.SEVEN_OF_CLUBS ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_HEARTS ],
      p1Points: [],
      p1FaceCards: [],
      topCard: Card.FOUR_OF_CLUBS,
      secondCard: Card.SIX_OF_DIAMONDS,
    });

    cy.playOneOffAndResolveAsPlayer(Card.SEVEN_OF_CLUBS);
    cy.get('[data-second-card=6-1]').should('be.visible')
      .click();
    cy.get('[data-move-choice=points]').click();

    cy.get('[data-revealed-top-card=4-0]').should('be.visible');
  });

  it('Keeps the opponent\'s hand revealed after the player\'s glasses are destroyed', () => {
    cy.loadGameFixture(0, {
      p0Hand: [ Card.ACE_OF_SPADES ],
      p0Points: [],
      p0FaceCards: [ Card.EIGHT_OF_SPADES ],
      p1Hand: [ Card.TWO_OF_HEARTS, Card.TEN_OF_HEARTS, Card.KING_OF_DIAMONDS ],
      p1Points: [],
      p1FaceCards: [],
      topCard: Card.SIX_OF_CLUBS,
    });

    // The glasses take effect on the next move
    cy.get('#deck').click();
    cy.playTargetedOneOffOpponent(Card.TWO_OF_HEARTS, Card.EIGHT_OF_SPADES, 'faceCard');
    cy.get('#cannot-counter-dialog').should('be.visible')
      .get('[data-cy=cannot-counter-resolve]')
      .click();

    // The glasses are gone, but the cards the player saw through them stay face up
    assertGameState(0, {
      p0Hand: [ Card.ACE_OF_SPADES, Card.SIX_OF_CLUBS ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.TEN_OF_HEARTS, Card.KING_OF_DIAMONDS ],
      p1Points: [],
      p1FaceCards: [],
      scrap: [ Card.EIGHT_OF_SPADES, Card.TWO_OF_HEARTS ],
      revealedCards: [ Card.TEN_OF_HEARTS, Card.KING_OF_DIAMONDS ],
    });
  });
});

/**
 * Glasses flip the opponent's hidden cards over where they sit. A card that is already face up, and
 * every card around it, keeps its element, its slot and its size the whole time, so nothing slides
 * sideways during the flip or after it.
 */
describe('Opponent hand slots when glasses reveal the hand', () => {
  const OPPONENT_HAND_CARD = '[data-opponent-hand-card]';
  // Flips and the hand's own enter, leave and move transitions, which shift cards until they finish
  const ANIMATING_CARD = [ '-enter-active', '-leave-active', '-move' ]
    .map((transitionClass) => `#opponent-hand-cards [class*="${transitionClass}"]`)
    .join(', ');
  // Any card flip, whether the face turns in, or turns out and then back in
  const FLIPPING_CARD = '#opponent-hand-cards [class*="flip-enter-active"], #opponent-hand-cards [class*="flip-leave-active"]';

  const slotOf = (card) => {
    const { left, top, width, height } = card.getBoundingClientRect();
    return { left, top, width, height };
  };

  // Reduce Motion turns every duration to 0, which would leave no flip to watch
  function useFullLengthAnimations() {
    cy.document().then((doc) => {
      doc.documentElement.style.setProperty('--duration-slow', '1s');
    });
  }

  function expectSameSlot(slot, slotBefore, description) {
    Object.entries(slotBefore).forEach(([ side, before ]) => {
      expect(slot[side], `${description} ${side}`).to.be.closeTo(before, 1);
    });
  }

  [
    { screen: 'phone', width: 375, height: 812 },
    { screen: 'desktop', width: 1920, height: 1080 },
  ].forEach(({ screen, width, height }) => {
    it(`Keeps every opponent card in its slot through the reveal on ${screen}`, () => {
      cy.viewport(width, height);
      cy.setupGameAsP0();
      cy.loadGameFixture(0, {
        p0Hand: [ Card.EIGHT_OF_SPADES, Card.ACE_OF_CLUBS ],
        p0Points: [],
        p0FaceCards: [],
        p1Hand: [ Card.KING_OF_HEARTS, Card.THREE_OF_CLUBS, Card.NINE_OF_DIAMONDS, Card.SIX_OF_SPADES ],
        p1Points: [],
        p1FaceCards: [],
        // Both players have already seen the king, so it is face up among the hidden cards
        revealedCards: [ Card.KING_OF_HEARTS ],
      });
      useFullLengthAnimations();
      cy.get('[data-opponent-hand-card=""]').should('have.length', 3);
      cy.get('[data-opponent-hand-card=13-2]').should('exist');
      cy.get(ANIMATING_CARD).should('not.exist');

      cy.get(OPPONENT_HAND_CARD).then(($cardsBefore) => {
        const cardsBefore = $cardsBefore.toArray();
        const slotsBefore = cardsBefore.map(slotOf);
        // Named by what they showed before the glasses, so the king is easy to spot in a failure
        const names = cardsBefore.map((card, index) =>
          `opponent hand card ${index} (${card.getAttribute('data-opponent-hand-card') || 'hidden'})`,
        );
        expect(names.some((name) => name.includes('13-2')), 'the face-up king is tracked').to.eq(true);
        // Every frame from before the glasses until the flips finish: each card's slot, and
        // whether a flip was running in that frame
        const frames = [];

        cy.window().then((win) => {
          const record = () => {
            frames.push({
              slots: cardsBefore.map(slotOf),
              flipping: Boolean(win.document.querySelector(FLIPPING_CARD)),
            });
            if (!win.__stopRecordingSlots) {
              win.requestAnimationFrame(record);
            }
          };
          win.__stopRecordingSlots = false;
          record();
        });

        // Player plays the eight of spades as glasses
        cy.get('[data-player-hand-card=8-3]').click();
        cy.get('[data-move-choice=faceCard]').click();
        cy.get('[data-opponent-hand-card=""]').should('not.exist');
        cy.get(ANIMATING_CARD).should('not.exist');
        cy.window().then((win) => {
          win.__stopRecordingSlots = true;
        });

        cy.then(() => {
          expect(frames.some(({ flipping }) => flipping), 'saw the cards flipping').to.eq(true);
          // One check per card: the furthest it strayed from its slot in any frame
          cardsBefore.forEach((_card, index) => {
            let worst = { drift: 0, side: 'left', frame: 0, flipping: false };
            frames.forEach(({ slots, flipping }, frame) => {
              Object.entries(slotsBefore[index]).forEach(([ side, before ]) => {
                const drift = Math.abs(slots[index][side] - before);
                if (drift > worst.drift) {
                  worst = { drift, side, frame, flipping };
                }
              });
            });
            const where = `${worst.side} in frame ${worst.frame}${worst.flipping ? ', while flipping' : ''}`;
            expect(worst.drift, `${names[index]} furthest from its slot (${where})`).to.be.at.most(1);
          });
        });

        cy.get(OPPONENT_HAND_CARD).then(($cardsAfter) => {
          const cardsAfter = $cardsAfter.toArray();
          expect(cardsAfter).to.have.length(cardsBefore.length);
          cardsAfter.forEach((card, index) => {
            expect(card, `${names[index]} keeps its element`).to.equal(cardsBefore[index]);
            expectSameSlot(slotOf(card), slotsBefore[index], `${names[index]} after the reveal`);
          });
        });
      });
    });
  });
});
