const query = `
PREFIX ex: <http://example.org/gtfs-de/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>

SELECT ?stationName ?routeName ?routeType
WHERE {
  {
    SELECT ?station WHERE {
      ?station a ex:Station .
    }
    ORDER BY RAND()
    LIMIT 1
  }
  
  ?station rdfs:label ?stationName .
  
  ?rs ex:station ?station ;
      ex:route ?route .
      
  ?route rdfs:label ?routeName ;
         ex:routeType ?routeType .
}
`;

const url = 'https://knowledge-graph.tail8597fd.ts.net/gtfs/query?query=' + encodeURIComponent(query) + '&output=json';

fetch(url)
  .then(res => res.json())
  .then(data => {
    console.log(JSON.stringify(data, null, 2));
  })
  .catch(err => console.error(err));
