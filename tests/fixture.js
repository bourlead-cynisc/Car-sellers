const ref = (name) => [{ id: 1, name }]
export default {
  brands: ref('Example'),
  engine_types: ref('Test engine'),
  body_types: ref('Test body'),
  transmission_types: ref('Test gearbox'),
  cars: Array.from({ length: 12 }, (_, i) => ({
    id: i + 1, name: 'Model ' + i, brand_id: 1, engine_type_id: 1, body_type_id: 1,
    transmission_type_id: 1, price: 10000 + i, year: 2015 + i, volume: 2,
  })),
}
