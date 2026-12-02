import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { extractTenupCompetition } from '../services/tenup-worker/parse-competition.mjs';
import { createHandler } from '../services/tenup-worker/server.mjs';
import { normalizeTenupCompetitionUrl } from '../shared/tenupCompetitionUrl.mjs';
// Reduced public championship rendering observed on October 19, 2026 (redesign).
const html = `<main><h1>Challenge Féminin Max Espiaut de Valence d'Agen</h1><h2>Format</h2>
<p><span>Simple : </span>1 - 3 sets à 6 jeux</p>
<p><span>Double : </span>4 - 2 sets à 6 jeux ; pt décisif ; 3ème set = SJD à 10 pts</p>
<p><span>Rencontres : </span>3 simples / 1 double</p>
<p><span>Double supplémentaire en cas d'égalité : </span>Non</p>
<h2>Points par match</h2><p><span>Nombre de points pour un simple : </span>1 point</p>
<p><span>Nombre de points pour un double : </span>2 points</p>
<p><span>Point de bonus pour les deux doubles gagnés : </span>Non</p></main>`;
// The worker serializes the parser into the page (`page.evaluate`): parse through its source
// text only, so a helper left outside the function fails here as it does on Ten'Up.
const evaluated = new Function('document', `return (${extractTenupCompetition.toString()})(document)`);
const parse = value => evaluated(new JSDOM(value).window.document);
test('championship links normalize query ordering and reject unsafe or incomplete links', () => {
 const base='https://tenup.fft.fr/championnat/82678463';
 assert.equal(normalizeTenupCompetitionUrl(base),base);
 assert.equal(normalizeTenupCompetitionUrl(` ${base}/?poule=513524&division=144146&phase=233672 `),`${base}?division=144146&phase=233672&poule=513524`);
 for (const value of [null,'https://evil.test/championnat/1',base+'?division=1',base+'?division=1&phase=2&poule=3&division=4',base+'?division=1&phase=2&poule=x',base+'?redirect=https://evil.test',base+'#fragment',base.replace('https:','http:'),base.replace('tenup.fft.fr','a:b@tenup.fft.fr'),base+'/rencontre/1']) assert.throws(()=>normalizeTenupCompetitionUrl(value),/Lien|lien/);
});
test('public championship prefill reads name and rules; unknown rules require manual review', () => {
 const result=parse(html);
 assert.equal(result.nom,"Challenge Féminin Max Espiaut de Valence d'Agen");
 assert.equal(result.format,'3S1D2');assert.equal(result.singles_set3_format,'normal');assert.deepEqual(result.warnings,[]);
 assert.equal(parse(html.replace('2 points','1 point')).format,'3S1D');
 assert.equal(parse(html.replace('1 - 3 sets à 6 jeux','2 - 2 sets à 6 jeux ; 3ème set = SJD à 10 pts')).singles_set3_format,'super_tiebreak');
 // Some championships spell the super tie-break "10 points" (GAN 35, October 2026).
 const points=parse(html.replace('1 - 3 sets à 6 jeux','2 - 2 sets à 6 jeux ; 3ème set = SJD à 10 points').replace('SJD à 10 pts</p>','SJD à 10 points</p>'));
 assert.equal(points.singles_set3_format,'super_tiebreak');assert.equal(points.format,'3S1D2');assert.deepEqual(points.warnings,[]);
 // Doubles in FFT format n°2, without deciding point (GAN 65 Messieurs, November 2026).
 const advantages=parse(html.replace('1 - 3 sets à 6 jeux','2 - 2 sets à 6 jeux ; 3ème set = SJD à 10 points').replace('4 - 2 sets à 6 jeux ; pt décisif ; 3ème set = SJD à 10 pts','2 - 2 sets à 6 jeux ; 3ème set = SJD à 10 points').replace('2 points','1 point'));
 assert.equal(advantages.format,'3S1D');assert.equal(advantages.singles_set3_format,'super_tiebreak');assert.deepEqual(advantages.warnings,[]);
 assert.equal(parse(html.replace('4 - 2 sets à 6 jeux ; pt décisif ; 3ème set = SJD à 10 pts','2 - 3 sets à 6 jeux')).format,null);
 // Two singles, one double worth 2 points (Challenge de la Garonne, November 2026).
 const garonne=html.replace('3 simples','2 simples');
 assert.equal(parse(garonne).format,'2S1D2');assert.deepEqual(parse(garonne).warnings,[]);
 assert.equal(parse(garonne.replace('2 points','1 point')).format,'2S1D');
 const unsupported=parse(html.replace('3 simples','5 simples').replace('1 - 3 sets à 6 jeux','Format inconnu'));
 assert.equal(unsupported.format,null);assert.equal(unsupported.singles_set3_format,null);assert.equal(unsupported.warnings.length,2);
 assert.equal(parse(html.replace('égalité : </span>Non','égalité : </span>Oui')).format,null);
 assert.equal(parse(html.replace('Double : </span>4','Double : </span>9')).format,null);
 assert.equal(parse(html.replace('3 simples / 1 double','inconnu')).format,null);
 assert.equal(parse(html.replace('2 points','3 points')).format,null);
 for(const value of ['<main><h1>Faute !</h1>500</main>',html.replace('<h2>Format</h2>','')]) assert.throws(()=>parse(value),/incomplète/);
});
test('youth championships with short sets are recognized (8/10 ans Orange, December 2026)', () => {
 const orange=html.replace('3 simples','2 simples').replace('2 points','1 point')
  .replace('1 - 3 sets à 6 jeux','6 - 2 sets à 4 jeux ; pt décisif ; JD à 3/3 ; 3ème set = SJD à 10 pts')
  .replace('4 - 2 sets à 6 jeux ; pt décisif ; 3ème set = SJD à 10 pts','5 - 2 sets à 3 jeux ; pt décisif ; JD à 2/2 ; 3ème set = SJD à 10 pts');
 const result=parse(orange);
 assert.equal(result.format,'2S1D');assert.equal(result.singles_set3_format,'super_tiebreak');
 assert.equal(result.singles_set_games,4);assert.equal(result.doubles_set_games,3);assert.deepEqual(result.warnings,[]);
 // Standard rules keep 6 games.
 assert.equal(parse(html).singles_set_games,6);assert.equal(parse(html).doubles_set_games,6);
 // Tie-break must sit at N-1/N-1; other lengths are not supported.
 for(const rule of ['6 - 2 sets à 4 jeux ; pt décisif ; JD à 2/2 ; 3ème set = SJD à 10 pts','6 - 2 sets à 5 jeux ; pt décisif ; JD à 4/4 ; 3ème set = SJD à 10 pts','6 - 2 sets à 4 jeux ; pt décisif ; JD à 3/3']) {
  const odd=parse(orange.replace('6 - 2 sets à 4 jeux ; pt décisif ; JD à 3/3 ; 3ème set = SJD à 10 pts',rule));
  assert.equal(odd.singles_set_games,null);assert.equal(odd.singles_set3_format,null);
 }
 const oddDouble=parse(orange.replace('JD à 2/2','JD à 3/3'));
 assert.equal(oddDouble.doubles_set_games,null);assert.equal(oddDouble.format,null);
});
test('worker accepts only public championship URLs for the competition mode', async () => {
 const calls=[];
 const handler=createHandler({token:'t'.repeat(32),extract:async(...args)=>{calls.push(args);return parse(html);}});
 const request=async input=>{
  let status,payload;
  await handler({method:'POST',url:'/extract',headers:{authorization:`Bearer ${'t'.repeat(32)}`},body:input},{writeHead:s=>{status=s},end:b=>{payload=JSON.parse(b)}});
  return {status,payload};
 };
 const url='https://tenup.fft.fr/championnat/82678463';
 assert.equal((await request({url,kind:'competition'})).status,200);
 assert.deepEqual(calls,[[url,'competition']]);
 assert.equal((await request({url,kind:'competition'})).status,200);assert.equal(calls.length,1);
 for(const input of [{url},{url,kind:'other'},{url:url+'?division=1',kind:'competition'},{url:'http://localhost',kind:'competition'}]) assert.equal((await request(input)).status,400);
});
