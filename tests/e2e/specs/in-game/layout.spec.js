import { assertGameState, playOutOfTurn } from '../../support/helpers';
import { Card } from '../../fixtures/cards';

const { _ } = Cypress;

// Wait until nothing inside the element is still sliding or flipping into place
const waitForTransitions = (selector) => {
  cy.get(selector).should(($element) => {
    // The game runs in its own window, so use that window's CSSTransition for instanceof
    const { CSSTransition } = $element[0].ownerDocument.defaultView;
    const moving = $element[0].getAnimations({ subtree: true })
      .filter((animation) => animation instanceof CSSTransition);
    expect(moving, `${selector} transitions still running`).to.have.length(0);
  });
};

const overflowViewports = [
  { name: 'mobile', width: 375, height: 667 },
  { name: 'tablet', width: 700, height: 800 },
  { name: 'desktop', width: 1280, height: 800 },
];

const fullHandFixture = {
  p0Hand: [
    Card.ACE_OF_CLUBS,
    Card.TWO_OF_CLUBS,
    Card.THREE_OF_CLUBS,
    Card.FOUR_OF_CLUBS,
    Card.FIVE_OF_CLUBS,
    Card.SIX_OF_CLUBS,
    Card.SEVEN_OF_CLUBS,
    Card.EIGHT_OF_CLUBS,
  ],
  p0Points: [],
  p0FaceCards: [],
  p1Hand: [ Card.ACE_OF_SPADES ],
  p1Points: [],
  p1FaceCards: [],
  scrap: [],
};

describe('Game View Layout', () => {
  beforeEach(() => {
    cy.setupGameAsP0();
  });

  it('Hides navbar on gameview page', () => {
    cy.get('[data-cy=nav-drawer]').should('not.exist');
  });

  it('Should display usernames of player and opponent', () => {
    cy.get('[data-cy=opponent-username]').should('be.visible');
    cy.get('[data-cy=player-username]').should('be.visible');
  });

  overflowViewports.forEach(({ name, width, height }) => {
    it(`Does not overflow horizontally at ${name} width`, () => {
      cy.viewport(width, height);
      cy.loadGameFixture(0, fullHandFixture);

      cy.document().then((document) => {
        const visibleWidth = document.documentElement.clientWidth;

        expect(document.documentElement.scrollWidth).to.equal(visibleWidth);
        [ '#game-view-wrapper', '#player-hand-cards', '[data-cy=hand-size-badge]' ]
          .forEach((selector) => {
            const { right } = document.querySelector(selector).getBoundingClientRect();
            expect(right, `${selector} right edge`).to.be.at.most(visibleWidth);
          });
      });
    });
  });

  // A full opponent hand is the hardest case to fit; the revealed version gives the player glasses
  const fullOpponentHand = [
    Card.TWO_OF_HEARTS,
    Card.THREE_OF_DIAMONDS,
    Card.FOUR_OF_SPADES,
    Card.FIVE_OF_HEARTS,
    Card.SIX_OF_DIAMONDS,
    Card.SEVEN_OF_SPADES,
    Card.NINE_OF_HEARTS,
    Card.TEN_OF_DIAMONDS,
  ];
  const opponentHandFixture = {
    p0Hand: [ Card.ACE_OF_CLUBS ],
    p0Points: [],
    p0FaceCards: [],
    p1Hand: fullOpponentHand,
    p1Points: [],
    p1FaceCards: [],
  };
  const opponentHandStates = {
    hidden: {
      fixture: opponentHandFixture,
      cards: '[data-opponent-hand-card=""]',
    },
    revealed: {
      fixture: { ...opponentHandFixture, p0FaceCards: [ Card.EIGHT_OF_CLUBS ] },
      cards: '[data-opponent-hand-card]:not([data-opponent-hand-card=""])',
    },
  };
  // Cypress device presets so the hand is checked across real screen shapes. Phones and tablets
  // are checked in both orientations; laptop presets are already landscape, and passing
  // 'landscape' to them would swap them into a tall portrait screen
  const opponentHandScreens = [
    [ 'iphone-se2', 'portrait' ],
    [ 'iphone-se2', 'landscape' ],
    [ 'iphone-xr', 'portrait' ],
    [ 'ipad-2', 'portrait' ],
    [ 'ipad-2', 'landscape' ],
    [ 'macbook-13' ],
    [ 'macbook-16' ],
  ];

  Object.entries(opponentHandStates).forEach(([ handState, { fixture, cards } ]) => {
    opponentHandScreens.forEach((screen) => {
      it(`Fits the ${handState} opponent hand on ${screen.join(' in ')}`, () => {
        cy.viewport(...screen);
        cy.loadGameFixture(0, fixture);
        cy.get(cards).should('have.length', fullOpponentHand.length);
        // Measure only once the cards have finished sliding and flipping into place
        waitForTransitions('#opponent-hand-cards');

        cy.document().then((document) => {
          const scoreTop = document.querySelector('#opponent-score').getBoundingClientRect().top;
          const handTop = document.querySelector('#opponent-hand-cards').getBoundingClientRect().top;

          // Measure each card's picture rather than the card element, since the picture can spill
          // out of the card's box. It must stay above the score and keep part of itself on screen
          document.querySelectorAll('[data-opponent-hand-card] img').forEach((picture) => {
            const { bottom } = picture.getBoundingClientRect();
            expect(bottom, 'opponent card bottom edge').to.be.at.most(scoreTop);
            expect(bottom, 'opponent card visible below the top of its strip').to.be.above(handTop);
          });

          // A full hand must never make the page scroll sideways
          expect(document.documentElement.scrollWidth).to.equal(document.documentElement.clientWidth);
        });
      });
    });
  });

  // A busy board just short of a win
  const busyBoardFixture = {
    p0Hand: [
      Card.ACE_OF_CLUBS,
      Card.TWO_OF_CLUBS,
      Card.THREE_OF_CLUBS,
      Card.FOUR_OF_CLUBS,
      Card.FIVE_OF_CLUBS,
      Card.SIX_OF_CLUBS,
      Card.SEVEN_OF_CLUBS,
      Card.NINE_OF_CLUBS,
    ],
    p0Points: [ Card.TEN_OF_CLUBS, Card.SIX_OF_SPADES, Card.ACE_OF_SPADES, Card.THREE_OF_SPADES ],
    p0FaceCards: [ Card.QUEEN_OF_CLUBS, Card.EIGHT_OF_CLUBS ],
    p1Hand: fullOpponentHand,
    p1Points: [ Card.TEN_OF_HEARTS, Card.NINE_OF_DIAMONDS, Card.ACE_OF_DIAMONDS ],
    p1FaceCards: [ Card.QUEEN_OF_DIAMONDS, Card.EIGHT_OF_HEARTS ],
    scrap: [ Card.ACE_OF_HEARTS, Card.TWO_OF_SPADES, Card.THREE_OF_HEARTS ],
  };
  // Devices in both orientations, the phone/tablet boundary, and short wide windows
  const resizeSteps = [
    [ 'macbook-16' ],
    [ 'ipad-2', 'landscape' ],
    [ 'ipad-2', 'portrait' ],
    [ 600, 800 ],
    [ 'iphone-xr', 'portrait' ],
    [ 'iphone-se2', 'portrait' ],
    [ 'iphone-se2', 'landscape' ],
    [ 1280, 500 ],
    [ 1600, 400 ],
    [ 'macbook-13' ],
  ];
  // Allowance for sub-pixel rounding in the browser's layout
  const tolerance = 1;

  it('Keeps the whole board on screen while the window is resized', () => {
    cy.loadGameFixture(0, busyBoardFixture);

    resizeSteps.forEach((size) => {
      const screen = size.join(' ');
      cy.viewport(...size);
      waitForTransitions('#game-view-wrapper');

      cy.document().should((document) => {
        const boxes = (selector) => [ ...document.querySelectorAll(selector) ]
          .map((element) => element.getBoundingClientRect());
        const box = (selector) => document.querySelector(selector).getBoundingClientRect();
        const { clientWidth, clientHeight, scrollWidth, scrollHeight } = document.documentElement;

        // The page never scrolls
        expect(scrollWidth, `${screen}: page width`).to.equal(clientWidth);
        expect(scrollHeight, `${screen}: page height`).to.equal(clientHeight);

        // Everything the player reads or clicks stays inside the window
        [
          '#deck',
          '#scrap',
          '#player-hand-cards',
          '#opponent-score > *',
          '#player-score > *',
          '[data-player-point-card] img',
          '[data-player-face-card] img',
          '[data-opponent-point-card] img',
          '[data-opponent-face-card] img',
        ].forEach((selector) => {
          boxes(selector).forEach(({ left, top, right, bottom }) => {
            expect(left, `${screen}: ${selector} left edge`).to.be.at.least(-tolerance);
            expect(top, `${screen}: ${selector} top edge`).to.be.at.least(-tolerance);
            expect(right, `${screen}: ${selector} right edge`).to.be.at.most(clientWidth + tolerance);
            expect(bottom, `${screen}: ${selector} bottom edge`).to.be.at.most(clientHeight + tolerance);
          });
        });

        // Neither score line is covered by the hand next to it
        const opponentHandBottom = box('#opponent-hand-cards').bottom;
        boxes('#opponent-score > *').forEach(({ top }) => {
          expect(top, `${screen}: opponent score below the opponent hand`).to.be.at.least(opponentHandBottom - tolerance);
        });
        const playerHandTop = box('#player-hand-cards').top;
        boxes('#player-score > *').forEach(({ bottom }) => {
          expect(bottom, `${screen}: player score above the player hand`).to.be.at.most(playerHandTop + tolerance);
        });

        // History title stays above its logs (phones have no history panel)
        const historyTitle = document.querySelector('.history-title');
        if (historyTitle) {
          const titleBottom = historyTitle.getBoundingClientRect().bottom;
          expect(titleBottom, `${screen}: history title above its logs`).to.be.at.most(box('#history-logs').top + tolerance);
        }
      });
    });
  });

  it('Three dialogs', () => {
    // Set Up
    cy.loadGameFixture(0, {
      p0Hand: [ Card.THREE_OF_CLUBS ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.TEN_OF_DIAMONDS ],
      p1Points: [ Card.ACE_OF_HEARTS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap: [ Card.ACE_OF_SPADES, Card.TEN_OF_HEARTS, Card.TEN_OF_SPADES ],
    });

    // Player plays three
    cy.get('[data-player-hand-card=3-0]').click(); // three of clubs
    cy.get('[data-move-choice=oneOff]').click();

    cy.get('#waiting-for-opponent-counter-scrim').should('be.visible');

    cy.resolveOpponent();

    cy.get('#waiting-for-opponent-counter-scrim').should('not.exist');

    cy.get('#three-dialog').should('be.visible');
    // resolve button should be disabled
    cy.get('[data-cy=three-resolve').should('be.disabled');

    // Player selects a card from scrap
    cy.get('[data-three-dialog-card=10-2]').click();
    cy.get('[data-cy=three-resolve').should('not.be.disabled')
      .click();

    assertGameState(0, {
      p0Hand: [ Card.TEN_OF_HEARTS ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.TEN_OF_DIAMONDS ],
      p1Points: [ Card.ACE_OF_HEARTS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap: [ Card.ACE_OF_SPADES, Card.THREE_OF_CLUBS, Card.TEN_OF_SPADES ],
    });

    // Player attempts to play out of turn
    cy.get('[data-player-hand-card=10-2]').click(); // ten of hearts
    playOutOfTurn('points');

    cy.playPointsOpponent(Card.TEN_OF_DIAMONDS);

    assertGameState(0, {
      p0Hand: [ Card.TEN_OF_HEARTS ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [],
      p1Points: [ Card.ACE_OF_HEARTS, Card.TEN_OF_DIAMONDS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap: [ Card.ACE_OF_SPADES, Card.THREE_OF_CLUBS, Card.TEN_OF_SPADES ],
    });
  });

  it('Click the scrap to view contents', () => {
    // Given-- the initial game state with 3 cards in the scrap
    const scrap = [
      Card.ACE_OF_SPADES,
      Card.TEN_OF_HEARTS,
      Card.TEN_OF_SPADES,
      Card.FOUR_OF_CLUBS,
      Card.TWO_OF_HEARTS,
      Card.EIGHT_OF_SPADES,
      Card.TWO_OF_CLUBS,
      Card.ACE_OF_CLUBS,
      Card.TWO_OF_DIAMONDS,
    ];
    cy.loadGameFixture(0, {
      p0Hand: [ Card.THREE_OF_CLUBS ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.TEN_OF_DIAMONDS ],
      p1Points: [ Card.ACE_OF_HEARTS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap,
    });

    // When-- Click the scrap
    cy.log('Clicking scrap');
    cy.get('#scrap').click();

    // Then-- Assert that the overlay that should show up does
    cy.get('#scrap-dialog').should('be.visible');

    // Make sure that the three cards in the scrap are shown
    cy.get('[data-scrap-dialog-card]').should('have.length', 9);
    cy.get('[data-scrap-dialog-card=1-3]').should('be.visible');
    cy.get('[data-scrap-dialog-card=10-2]').should('be.visible');
    cy.get('[data-scrap-dialog-card=10-3]').should('be.visible');

    // Given-- the scrap is currently open
    // When-- Close it with X
    cy.log('Closing scrap with X');
    cy.get('[data-cy=close-scrap-dialog-x]').click();
    // Then-- Scrap should be closed
    cy.get('#scrap-dialog').should('not.be.visible');

    // Given-- the scrap is currently open
    cy.get('#scrap').click();
    cy.get('#scrap-dialog').should('be.visible');
    // When-- Close it with the close button
    cy.log('Closing scrap with button');
    cy.get('[data-cy=close-scrap-dialog-button]').click();
    // Then-- Scrap should be closed
    cy.get('#scrap-dialog').should('not.be.visible');

    // Given -- the scrap is currently open
    cy.get('#scrap').click();
    cy.get('#scrap-dialog').should('be.visible');

    // Then-- All cards should be in ascending rank order
    const mapElementsToRank = (elements) => {
      return _.map(elements, (element) => {
        return Number(element.attributes['data-scrap-dialog-card'].value.split('-')[0]);
      });
    };
    cy.get('[data-scrap-dialog-card]')
      .then(mapElementsToRank)
      .then((elementRanks) => {
        const sortedScrapRanksFromFixture = _.sortBy(scrap, 'rank').map((card) => card.rank);
        expect(elementRanks).to.deep.equal(sortedScrapRanksFromFixture);
      });
  });

  it('Clicking the scrap while empty shows that it is empty', () => {
    // Given-- the initial game state with 3 cards in the scrap
    cy.loadGameFixture(0, {
      p0Hand: [ Card.THREE_OF_CLUBS ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.TEN_OF_DIAMONDS ],
      p1Points: [ Card.ACE_OF_HEARTS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap: [],
    });

    // When-- Click the scrap
    cy.log('Clicking scrap');
    cy.get('#scrap').click();

    // Then-- Assert that the overlay that should show up does and that there are no cards in it
    cy.get('#scrap-dialog').should('be.visible')
      .should('contain', 'There are no cards in the scrap pile.');
  });
});

describe('Four dialogs layout', () => {
  beforeEach(() => {
    cy.setupGameAsP1();
  });

  it('Four dialogs', () => {
    cy.loadGameFixture(1, {
      p0Hand: [ Card.FOUR_OF_CLUBS, Card.ACE_OF_HEARTS ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.FOUR_OF_SPADES, Card.ACE_OF_DIAMONDS, Card.TEN_OF_HEARTS, Card.KING_OF_HEARTS ],
      p1Points: [],
      p1FaceCards: [],
    });

    // Opponent plays four
    cy.playOneOffOpponent(Card.FOUR_OF_CLUBS);
    // Player cannot counter
    cy.get('#cannot-counter-dialog').should('be.visible')
      .get('[data-cy=cannot-counter-resolve]')
      .click();

    // Reveal Dialog appears (you must reveal three cards)
    cy.get('#four-reveal-dialog').should('be.visible');
    cy.log('Choosing three cards to reveal');
    cy.get('[data-cy=submit-four-reveal-dialog]').should('be.disabled'); // can't prematurely submit
    cy.get('[data-four-reveal-card=4-3]').click(); // four of spades
    cy.get('[data-four-reveal-card=1-1]').click(); // ace of diamonds
    cy.get('[data-four-reveal-card=10-2]').click(); // ten of hearts
    // A fourth selection replaces the earliest one
    cy.get('[data-four-reveal-card=13-2]').click(); // king of hearts
    cy.get('[data-four-reveal-card=4-3]').should('not.have.class', 'is-selected');
    cy.get('[data-four-reveal-card=13-2]').should('have.class', 'is-selected');
    cy.get('[data-cy=submit-four-reveal-dialog]').click(); // submit choice to reveal

    // Opponent chooses two of the revealed cards
    cy.get('#waiting-for-opponent-choose-four-discards-scrim').should('be.visible');
    cy.get('[data-overlay-revealed-card=4-3]').should('not.exist');
    cy.discardFourOpponent(Card.ACE_OF_DIAMONDS, Card.KING_OF_HEARTS);

    assertGameState(1, {
      p0Hand: [ Card.ACE_OF_HEARTS ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.FOUR_OF_SPADES, Card.TEN_OF_HEARTS ],
      p1Points: [],
      p1FaceCards: [],
      scrap: [ Card.FOUR_OF_CLUBS, Card.ACE_OF_DIAMONDS, Card.KING_OF_HEARTS ],
    });
  });
});

describe.skip('Aesthetic tests', () => {
  beforeEach(() => {
    cy.setupGameAsP0();
  });

  it('Many cards on field', () => {
    // Set Up
    cy.loadGameFixture(0, {
      p0Hand: [ Card.EIGHT_OF_SPADES, Card.QUEEN_OF_DIAMONDS ],
      p0Points: [ Card.ACE_OF_SPADES, Card.ACE_OF_CLUBS, Card.ACE_OF_DIAMONDS, Card.ACE_OF_HEARTS ],
      p0FaceCards: [ Card.KING_OF_HEARTS, Card.KING_OF_DIAMONDS, Card.KING_OF_CLUBS, Card.EIGHT_OF_HEARTS ],
      p1Hand: [ Card.SIX_OF_HEARTS, Card.QUEEN_OF_HEARTS, Card.EIGHT_OF_CLUBS ],
      p1Points: [],
      p1FaceCards: [],
    });
  });

  it('Quadruple jacks with a few cards', () => {
    // Set Up
    cy.loadGameFixture(0, {
      p0Hand: [ Card.ACE_OF_SPADES, Card.JACK_OF_CLUBS, Card.KING_OF_SPADES, Card.JACK_OF_HEARTS ],
      p0Points: [ Card.TEN_OF_SPADES ],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_HEARTS, Card.ACE_OF_DIAMONDS, Card.JACK_OF_DIAMONDS, Card.JACK_OF_SPADES ],
      p1Points: [ Card.TEN_OF_HEARTS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
    });

    // Play jack of clubs on ten of hearts
    cy.get('[data-player-hand-card=11-0]').click();
    cy.get('[data-move-choice=jack]').click();
    cy.get('[data-opponent-point-card=10-2]').click();

    assertGameState(0, {
      p0Hand: [ Card.ACE_OF_SPADES, Card.KING_OF_SPADES, Card.JACK_OF_HEARTS ],
      p0Points: [ Card.TEN_OF_SPADES, Card.TEN_OF_HEARTS ],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_HEARTS, Card.ACE_OF_DIAMONDS, Card.JACK_OF_DIAMONDS, Card.JACK_OF_SPADES ],
      p1Points: [],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap: [],
    });

    cy.get('[data-player-hand-card]').should('have.length', 3);
    cy.get('#turn-indicator').contains('OPPONENT\'S TURN');

    // opponent plays 2nd Jack
    cy.playJackOpponent(Card.JACK_OF_DIAMONDS, Card.TEN_OF_HEARTS);

    assertGameState(0, {
      p0Hand: [ Card.ACE_OF_SPADES, Card.KING_OF_SPADES, Card.JACK_OF_HEARTS ],
      p0Points: [ Card.TEN_OF_SPADES ],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_HEARTS, Card.ACE_OF_DIAMONDS, Card.JACK_OF_SPADES ],
      p1Points: [ Card.TEN_OF_HEARTS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap: [],
    });

    // Player plays 3rd jack
    cy.get('[data-player-hand-card=11-2]').click();
    cy.get('[data-move-choice=jack]').click();
    cy.get('[data-opponent-point-card=10-2]').click({ force: true });

    assertGameState(0, {
      p0Hand: [ Card.ACE_OF_SPADES, Card.KING_OF_SPADES ],
      p0Points: [ Card.TEN_OF_SPADES, Card.TEN_OF_HEARTS ],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_HEARTS, Card.ACE_OF_DIAMONDS, Card.JACK_OF_SPADES ],
      p1Points: [],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap: [],
    });

    cy.get('#turn-indicator').contains('OPPONENT\'S TURN');

    // Opponent plays 4th jack
    cy.playJackOpponent(Card.JACK_OF_SPADES, Card.TEN_OF_HEARTS);

    assertGameState(0, {
      p0Hand: [ Card.ACE_OF_SPADES, Card.KING_OF_SPADES ],
      p0Points: [ Card.TEN_OF_SPADES ],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_HEARTS, Card.ACE_OF_DIAMONDS ],
      p1Points: [ Card.TEN_OF_HEARTS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap: [],
    });
  });

  it('Triple jacks on a card with multiple other cards', () => {
    // Set Up
    cy.loadGameFixture(0, {
      p0Hand: [ Card.ACE_OF_SPADES, Card.JACK_OF_CLUBS, Card.KING_OF_SPADES, Card.JACK_OF_HEARTS ],
      p0Points: [ Card.ACE_OF_CLUBS, Card.TWO_OF_SPADES, Card.TWO_OF_CLUBS ],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_HEARTS, Card.ACE_OF_DIAMONDS, Card.JACK_OF_DIAMONDS, Card.JACK_OF_SPADES ],
      p1Points: [ Card.TEN_OF_HEARTS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
    });

    // Play jack of clubs on ten of hearts
    cy.get('[data-player-hand-card=11-0]').click();
    cy.get('[data-move-choice=jack]').click();
    cy.get('[data-opponent-point-card=10-2]').click();

    assertGameState(0, {
      p0Hand: [ Card.ACE_OF_SPADES, Card.KING_OF_SPADES, Card.JACK_OF_HEARTS ],
      p0Points: [ Card.ACE_OF_CLUBS, Card.TWO_OF_SPADES, Card.TEN_OF_HEARTS, Card.TWO_OF_CLUBS ],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_HEARTS, Card.ACE_OF_DIAMONDS, Card.JACK_OF_DIAMONDS, Card.JACK_OF_SPADES ],
      p1Points: [],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap: [],
    });

    cy.get('[data-player-hand-card]').should('have.length', 3);
    cy.get('#turn-indicator').contains('OPPONENT\'S TURN');

    // Opponent plays 2nd jack
    cy.playJackOpponent(Card.JACK_OF_DIAMONDS, Card.TEN_OF_HEARTS);

    assertGameState(0, {
      p0Hand: [ Card.ACE_OF_SPADES, Card.KING_OF_SPADES, Card.JACK_OF_HEARTS ],
      p0Points: [ Card.ACE_OF_CLUBS, Card.TWO_OF_SPADES, Card.TWO_OF_CLUBS ],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_HEARTS, Card.ACE_OF_DIAMONDS, Card.JACK_OF_SPADES ],
      p1Points: [ Card.TEN_OF_HEARTS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap: [],
    });

    // Player plays 3rd jack
    cy.get('[data-player-hand-card=11-2]').click();
    cy.get('[data-move-choice=jack]').click();
    cy.get('[data-opponent-point-card=10-2]').click({ force: true });

    assertGameState(0, {
      p0Hand: [ Card.ACE_OF_SPADES, Card.KING_OF_SPADES ],
      p0Points: [ Card.ACE_OF_CLUBS, Card.TWO_OF_SPADES, Card.TEN_OF_HEARTS, Card.TWO_OF_CLUBS ],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_HEARTS, Card.ACE_OF_DIAMONDS, Card.JACK_OF_SPADES ],
      p1Points: [],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
      scrap: [],
    });
  });

  it('Four cards, each with a jack', () => {
    // Set Up
    cy.loadGameFixture(0, {
      p0Hand: [ Card.JACK_OF_CLUBS, Card.JACK_OF_HEARTS, Card.JACK_OF_DIAMONDS, Card.JACK_OF_SPADES ],
      p0Points: [],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_SPADES, Card.ACE_OF_DIAMONDS, Card.ACE_OF_CLUBS ],
      p1Points: [ Card.ACE_OF_HEARTS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
    });

    // Play jack of clubs on ace of hearts
    cy.get('[data-player-hand-card=11-0]').click();
    cy.get('[data-move-choice=jack]').click();
    cy.get('[data-opponent-point-card=1-2]').click();

    cy.playPointsOpponent(Card.ACE_OF_SPADES);

    assertGameState(0, {
      p0Hand: [ Card.JACK_OF_HEARTS, Card.JACK_OF_DIAMONDS, Card.JACK_OF_SPADES ],
      p0Points: [ Card.ACE_OF_HEARTS ],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_DIAMONDS, Card.ACE_OF_CLUBS ],
      p1Points: [ Card.ACE_OF_SPADES ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
    });

    // Play jack
    cy.get('[data-player-hand-card=11-1]').click();
    cy.get('[data-move-choice=jack]').click();
    cy.get('[data-opponent-point-card=1-3]').click();

    cy.playPointsOpponent(Card.ACE_OF_DIAMONDS);

    assertGameState(0, {
      p0Hand: [ Card.JACK_OF_HEARTS, Card.JACK_OF_SPADES ],
      p0Points: [ Card.ACE_OF_HEARTS, Card.ACE_OF_SPADES ],
      p0FaceCards: [],
      p1Hand: [ Card.ACE_OF_CLUBS ],
      p1Points: [ Card.ACE_OF_DIAMONDS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
    });

    // Play jack
    cy.get('[data-player-hand-card=11-2]').click();
    cy.get('[data-move-choice=jack]').click();
    cy.get('[data-opponent-point-card=1-1]').click();

    cy.playPointsOpponent(Card.ACE_OF_CLUBS);

    assertGameState(0, {
      p0Hand: [ Card.JACK_OF_SPADES ],
      p0Points: [ Card.ACE_OF_HEARTS, Card.ACE_OF_SPADES, Card.ACE_OF_DIAMONDS ],
      p0FaceCards: [],
      p1Hand: [],
      p1Points: [ Card.ACE_OF_CLUBS ],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
    });

    // Play jack of spades on ace of clubs
    cy.get('[data-player-hand-card=11-3]').click();
    cy.get('[data-move-choice=jack]').click();
    cy.get('[data-opponent-point-card=1-0]').click();

    assertGameState(0, {
      p0Hand: [],
      p0Points: [ Card.ACE_OF_HEARTS, Card.ACE_OF_SPADES, Card.ACE_OF_DIAMONDS, Card.ACE_OF_CLUBS ],
      p0FaceCards: [],
      p1Hand: [],
      p1Points: [],
      p1FaceCards: [ Card.KING_OF_HEARTS ],
    });
  });
});
