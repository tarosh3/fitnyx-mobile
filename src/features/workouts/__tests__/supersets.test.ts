import { groupsAfterMove, linkNext, supersetLabel, supersetPlace, tidyGroups, unlinkTarget } from '../supersets';

const _ = null;

describe('supersets', () => {
  it('joins an exercise with the next, and grows an existing superset', () => {
    expect(linkNext([_, _, _], 0)).toEqual([1, 1, _]);
    expect(linkNext([1, 1, _], 1)).toEqual([1, 1, 1]);
    expect(linkNext([_, 1, 1], 0)).toEqual([1, 1, 1]);
    expect(linkNext([1, 1, 2, 2], 1)).toEqual([1, 1, 1, 1]);
    expect(linkNext([1, 1, _, _], 2)).toEqual([1, 1, 2, 2]);
    expect(linkNext([_, _], 1)).toEqual([_, _]); // nothing below the last one
  });

  it('is no superset once only one is left', () => {
    expect(tidyGroups([1, _, 1])).toEqual([_, _, _]);
    expect(tidyGroups([3, 3, _, 1, 1])).toEqual([1, 1, _, 2, 2]);
    expect(tidyGroups([undefined, 2, 2])).toEqual([_, 1, 1]);
  });

  it('joins when dropped inside, leaves when dragged away', () => {
    expect(groupsAfterMove([1, _, 1], 1)).toEqual([1, 1, 1]);
    expect(groupsAfterMove([1, _, 1], 2)).toEqual([_, _, _]);
    expect(groupsAfterMove([1, 1, _, 1], 3)).toEqual([1, 1, _, _]);
  });

  it('takes the middle one out below, so the others stay together', () => {
    expect(unlinkTarget([1, 1, 1, _], 1)).toBe(2);
    expect(unlinkTarget([1, 1, 1], 0)).toBe(0);
    expect(unlinkTarget([1, 1], 1)).toBe(1);
  });

  it('names the place', () => {
    expect(supersetLabel(supersetPlace([_, 1, 1, 2, 2], 4)!)).toBe('Superset B · 2 of 2');
    expect(supersetPlace([_, 1, 1], 0)).toBeNull();
  });
});
