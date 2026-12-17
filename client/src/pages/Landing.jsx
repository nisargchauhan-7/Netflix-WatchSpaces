import { Link } from 'react-router-dom';
import { SiteNav, SiteFooter } from '../components/SiteChrome.jsx';
import SyncDemo from '../components/SyncDemo.jsx';

const FAQ = [
  ['Do I need to install anything?', 'No. Rooms run in the browser. The host creates a room and shares a short invite code or link.'],
  ['How does it keep everyone in sync?', 'The host controls play, pause and seek. Every viewer reports where their player is, and the server nudges anyone who has drifted: a slight speed change for small gaps, a jump only for big ones.'],
  ['Can the AI make things up?', 'It answers from the notes written for that film (characters, scenes, trivia, glossary) and shows which note each answer came from. If the notes do not cover a question, it says so. It never reveals scenes you have not reached.'],
  ['Can I use my own videos?', 'Admins add a video link and upload a timeline file for it. The timeline is checked against a schema, and a file with errors is rejected with a list of what to fix.'],
  ['Is this a paid product?', 'There is a free plan. Pro and Studio raise the room size from 8 to 25 or 50 people. In this project build, checkout runs in test mode or as a demo, so no real money is taken unless the owner connects a live payment account.'],
];

export default function Landing() {
  return (
    <>
      <SiteNav />
      <main>
        <section className="hero">
          <div>
            <h1>Press play together.</h1>
            <p className="lead">Rooms where everyone sees the same frame at the same time, with an AI co-pilot that knows which scene you are in.</p>
            <div className="ctas">
              <Link to="/signup" className="btn primary large">Start a room</Link>
              <a href="#how" className="btn large">See how it works</a>
            </div>
            <p className="fine">Free to try. Sign up with an email and a password.</p>
          </div>
          <SyncDemo />
        </section>

        <section className="section" id="features">
          <h2>Everything a watch party was missing</h2>
          <p className="sub">Sync is the floor. The rest is what happens around the film.</p>

          <div className="feature">
            <div className="copy">
              <h3>One frame, for everyone</h3>
              <p>Pause, seek, buffer: the host's action reaches the room immediately. Late joiners land on the right second. If the host drops, the room pauses for everyone and a new host is chosen the same way every time.</p>
            </div>
            <div className="mini">
              <span className="tag">Host paused at 12:04</span>
              <div className="opt"><span>You</span><span className="muted">12:04.0</span></div>
              <div className="opt"><span>Guest</span><span className="muted">12:04.0</span></div>
              <div className="opt"><span>Guest, just joined</span><span className="muted">12:04.0</span></div>
            </div>
          </div>

          <div className="feature">
            <div className="copy">
              <h3>Ask the scene</h3>
              <p>Type a question in the room and get an answer grounded in the film's own notes, with the source shown next to it. Choose how chatty the co-pilot is: quiet, normal or detailed.</p>
              <ul><li>Answers cite the note they came from</li><li>No spoilers: it only uses what has already played</li><li>Honest when it does not know</li></ul>
            </div>
            <div className="mini">
              <div className="bubble q" style={{ alignSelf: 'flex-end' }}>What does open movie mean?</div>
              <div className="bubble a">A film whose source files and tools are released openly, so others can study and remix them.<br /><span className="src">Source: Open movie, 0:40</span></div>
              <span className="tag">Trivia card appears at 0:20</span>
            </div>
          </div>

          <div className="feature">
            <div className="copy">
              <h3>Let the room decide</h3>
              <p>At points the film's team has approved, the host can open a short vote on a small variation, like an alternate caption. The winner is applied for everyone at the same moment.</p>
            </div>
            <div className="mini">
              <span className="tag">Vote closes in 9 seconds</span>
              <div className="opt"><i style={{ width: '70%' }} /><span>Original caption</span><span>7</span></div>
              <div className="opt"><i style={{ width: '30%' }} /><span>Alternate caption</span><span>3</span></div>
            </div>
          </div>

          <div className="feature">
            <div className="copy">
              <h3>Hosts stay in charge</h3>
              <p>Mute or remove someone, lock the room once everyone is in, or hand the host role to a friend. The server enforces every one of these, not just the buttons.</p>
            </div>
            <div className="mini">
              <div className="opt"><span>Maya</span><span className="muted">Host</span></div>
              <div className="opt"><span>Arjun</span><span className="muted">Muted</span></div>
              <div className="opt"><span>Room</span><span className="muted">Locked</span></div>
            </div>
          </div>

          <div className="feature">
            <div className="copy">
              <h3>After the credits</h3>
              <p>Your dashboard keeps what you watched and suggests what to watch next, using your ratings, your favourite genres and what your co-viewers liked. Every finished room shows its length, peak audience, questions asked and chat volume.</p>
            </div>
            <div className="mini">
              <span className="tag">Recommended for you</span>
              <div className="opt"><span>Matches the genres you like</span></div>
              <div className="opt"><span>Liked by people who liked what you liked</span></div>
            </div>
          </div>
        </section>

        <section className="section" id="how">
          <h2>From sign-up to first scene in three steps</h2>
          <p className="sub">No setup for the people you invite.</p>
          <ol className="steps">
            <li><h3>Pick a film and open a room</h3><p>Choose a title, set the room size, and decide whether voting and trivia are on.</p></li>
            <li><h3>Share the invite</h3><p>Send the short code or link. Guests sign in and land in the room.</p></li>
            <li><h3>Press play</h3><p>Everyone follows the host. Ask the co-pilot, react, chat, vote.</p></li>
          </ol>
        </section>

        <section className="section tight" id="faq">
          <h2>Questions</h2>
          <div className="faq" style={{ marginTop: '1.6rem' }}>
            {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </section>

        <div className="cta-band">
          <h2>Your next movie night starts with one invite code.</h2>
          <Link to="/signup" className="btn primary large">Create a free account</Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
