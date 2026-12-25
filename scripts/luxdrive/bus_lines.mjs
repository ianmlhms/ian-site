/* The bus lines of Lux Drive for the bake: the points a line passes in its order (on the right-hand side of the street it uses; reach = m around the point), what its
 * destination board says from which place on, and its vehicles. */
const via = (name, x, z, reach) => ({ name, at: [x, z], reach });
export const LINES = [
  { line: '18', buses: ['artic', 'solo', 'artic', 'solo'],
    via: [via('Rond-Point Serra', 8436, 6122, 14), via('Kennedy, to the city', 7300, 7146, 8), via('Rout Bréck', 5440, 7989, 20), via('Glacis', 4742, 8060, 20), via('Batty Weber', 4008, 7642, 5),
      via('Avenue de la Faïencerie', 4474, 8240, 8), via('Rout Bréck, to Kirchberg', 5489, 8009, 14), via('Kennedy, to Luxexpo', 7900, 6598, 5)],
    boards: [[[8436, 6122], ['LIMPERTSBERG', 'Batty Weber']], [[4008, 7642], ['KIRCHBERG', 'Luxexpo']]] },
  { line: '2', buses: ['solo', 'artic', 'solo'],
    via: [via('Pont Adolphe', 4830, 9110, 25), via('Avenue de la Liberté', 5074, 9551, 6), via('Gare Centrale', 5250, 10134, 8), via('Rocade', 5485, 10133, 8), via("Boulevard d'Avranches", 5482, 9468, 8),
      via('Passerelle', 5316, 9325, 8), via('Roosevelt', 5104, 9009, 14)],
    boards: [[[5343, 10318], ['CENTRE', 'F.D. Roosevelt']], [[4846, 8976], ['GARE', 'Rocade']]] },
  { line: '21', buses: ['solo'],
    via: [via('Lycée des Garçons', 4564, 7838, 14), via('Batty Weber', 4008, 7642, 5), via('Avenue de la Faïencerie', 4474, 8240, 8), via('Glacis', 4742, 8060, 20)],
    boards: [[[4704, 7980], ['LIMPERTSBERG', 'Batty Weber']], [[3910, 7727], ['CENTRE', 'Glacis']]] },
  { line: '14', buses: ['solo', 'solo'],
    via: [via('Rheinsheim', 4410, 9253, 14), via('Athénée', 3668, 9438, 14), via('Merl', 3031, 9860, 30), via('Route de Longwy', 3115, 9381, 14), via('Avenue du 10 Septembre', 3904, 9100, 18),
      via('Avenue Monterey', 4500, 8919, 8)],
    boards: [[[4777, 8982], ['MERL', 'Barrière']], [[2732, 9437], ['CENTRE', 'Hamilius']]] },
];
