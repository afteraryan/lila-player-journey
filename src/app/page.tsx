import ViewerBoot from "@/viewer/ViewerBoot";

// The page is an empty shell: src/viewer/viewer.js fills the panel, view bar,
// map key and match card once it starts in the browser.
export default function Home() {
  return (
    <>
      <main className="work" id="work">
        <div className="side">
          <div className="brand">
            <b>LILA BLACK</b>
            <span>Player journeys</span>
          </div>
          <aside className="panel" id="panel"></aside>
        </div>
        <section className="mapcol">
          <nav className="viewbar" id="viewbar" aria-label="View"></nav>
          <div className="mapwrap" aria-label="Map">
            <canvas id="map"></canvas>
            <div className="mstate" id="mstate" hidden></div>
            <div className="key" id="key" role="group" aria-label="Map layers">
              <button className="keytog" id="keytog" aria-expanded="false">
                Layers
              </button>
              <div className="keybody" id="keybody"></div>
            </div>
            <div className="card" id="card" hidden></div>
            <div className="zoom">
              <button id="zin" aria-label="Zoom in">+</button>
              <button id="zout" aria-label="Zoom out">&minus;</button>
              <button id="zfit" className="fit" aria-label="Fit map">
                Fit
              </button>
            </div>
          </div>
        </section>
      </main>
      <div className="pop" id="pop" hidden></div>
      <ViewerBoot />
    </>
  );
}
