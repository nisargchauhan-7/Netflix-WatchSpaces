const { pickResult, posterUrlFromPath, norm } = require('../src/lib/posters');

describe('poster helpers', () => {
  test('builds a TMDB image address only from a safe path', () => {
    expect(posterUrlFromPath('/abc123.jpg')).toBe('https://image.tmdb.org/t/p/w342/abc123.jpg');
    expect(posterUrlFromPath('/../../evil.jpg')).toBe('');
    expect(posterUrlFromPath('https://evil.example/x.jpg')).toBe('');
    expect(posterUrlFromPath(undefined)).toBe('');
  });

  test('normalises names for matching', () => {
    expect(norm('Brooklyn Nine-Nine')).toBe('brooklyn nine nine');
    expect(norm('Tom & Jerry')).toBe('tom and jerry');
  });

  test('picks the result with the same name and a close year', () => {
    const results = [
      { name: 'The Office', first_air_date: '2001-07-09', poster_path: '/uk.jpg' },
      { name: 'The Office', first_air_date: '2005-03-24', poster_path: '/us.jpg' },
    ];
    expect(pickResult(results, 'The Office', 2005).poster_path).toBe('/us.jpg');
  });

  test('returns null instead of guessing', () => {
    expect(pickResult([{ title: 'Inception Reborn', release_date: '2010-07-16', poster_path: '/x.jpg' }], 'Inception', 2010)).toBeNull();
    expect(pickResult([{ title: 'Inception', release_date: '1999-01-01', poster_path: '/x.jpg' }], 'Inception', 2010)).toBeNull();
    expect(pickResult([{ title: 'Inception', release_date: '2010-07-16', poster_path: null }], 'Inception', 2010)).toBeNull();
    expect(pickResult([], 'Inception', 2010)).toBeNull();
    expect(pickResult(undefined, 'Inception', 2010)).toBeNull();
  });

  test('accepts a TMDB subtitle only when the year matches too', () => {
    const r = [{ name: 'Demon Slayer: Kimetsu no Yaiba', first_air_date: '2019-04-06', poster_path: '/ds.jpg' }];
    expect(pickResult(r, 'Demon Slayer', 2019).poster_path).toBe('/ds.jpg');
    expect(pickResult(r, 'Demon Slayer', 2005)).toBeNull();
    expect(pickResult(r, 'Demon Slayer', null)).toBeNull();
  });
  test('ignores a leading "The" and punctuation', () => {
    expect(pickResult([{ name: 'Simpsons', first_air_date: '1989-12-17', poster_path: '/s.jpg' }], 'The Simpsons', 1989).poster_path).toBe('/s.jpg');
    expect(pickResult([{ name: 'Steins;Gate', first_air_date: '2011-04-06', poster_path: '/sg.jpg' }], 'Steins Gate', 2011).poster_path).toBe('/sg.jpg');
  });
  test('a different title that merely starts with the same words is not a match', () => {
    expect(pickResult([{ name: 'Naruto the Movie', release_date: '2002-01-01', poster_path: '/n.jpg' }], 'Naruto', 2002)).toBeNull();
  });
});
