import { Footer, Header } from '../parts/Page';

export function Missing() {
  return (
    <>
      <Header title="No page here" />
      <main className="words">
        <section>
          <h2>Did not finish</h2>
          <p className="lead">There is no page at this address.</p>
          <p className="actions">
            <a className="button main" href="/">
              Watch the race
            </a>
          </p>
        </section>
      </main>
      <Footer />
    </>
  );
}
