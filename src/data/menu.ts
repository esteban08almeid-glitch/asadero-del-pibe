export type MenuItem = {
  name: string;
  price: string;
  desc: string;
  cab?: boolean;
  img?: string;
};

export type MenuCategory = {
  label: string;
  banner: string;
  items: MenuItem[];
};

export const menuData: Record<string, MenuCategory> = {
  pibes: {
    label: 'Pibes',
    banner:
      'Todos los Pibes incluyen: Sopa Minestrone o Consomé de Pollo, Empanada al gusto y Ensalada Mixta, Espinacas a la crema o Papa a la crema.',
    items: [
      { name: 'Pibe Bife de Chorizo 300 grs', price: '$518.00', desc: 'Clásico corte argentino asado al carbón.', cab: true, img: '/img/dish_ribeye.jpeg' },
      { name: 'Pibe Arrachera 300 grs', price: '$518.00', desc: 'Corte suave a la parrilla con guarniciones tradicionales.', cab: true, img: '/img/dish_tbone.jpeg' },
      { name: 'Pibe Churrasco 300 grs', price: '$518.00', desc: 'Corte tradicional al carbón.', cab: true },
      { name: 'Pibe Pollo a la Parrilla', price: '$410.00', desc: 'Pollo sazonado y asado lentamente al carbón.' },
    ],
  },
  cortes: {
    label: 'Cortes',
    banner: 'Cortes Certified Angus Beef® asados al carbón natural.',
    items: [
      { name: 'T-Bone Steak Especial 500 grs', price: '$980.00', desc: 'Exquisito corte con hueso, asado a las brasas con mantequilla de hierbas.', cab: true, img: '/img/dish_tbone.jpeg' },
      { name: 'Bife de Chorizo Prime 500 grs', price: '$1,350.00', desc: 'Incluye 2 sopas ó 2 empanadas y Ensalada Mixta.', cab: true },
      { name: 'Ribeye Especial al Carbón 600 grs', price: '$890.00', desc: 'Corte jugoso con marmoleo perfecto, asado a las brasas.', cab: true, img: '/img/dish_ribeye.jpeg' },
      { name: 'Corte en Parrilla de Hierro', price: '$680.00', desc: 'Servido en sartén caliente con cebollas caramelizadas y chiles toreados.' },
      { name: 'Filete de Salmón a las Brasas', price: '$560.00', desc: 'Salmón tierno a la parrilla, puré de papa cremoso y tomates rostizados.', img: '/img/dish_salmon.jpeg' },
    ],
  },
  entradas: {
    label: 'Entradas y Sopas',
    banner: 'Entradas de parrilla y sopas preparadas al momento.',
    items: [
      { name: 'Ensalada Especial Gardel', price: '$195.00', desc: 'Higos frescos, fresas jugosas, lechuga y esferas de queso de cabra con ajonjolí negro.', img: '/img/dish_ensalada.jpeg' },
      { name: 'Pan de Campo de la Casa', price: '$65.00', desc: 'Pan artesanal rústico recién horneado con mantequilla.' },
      { name: 'Chorizo tipo Argentino', price: '$138.00', desc: 'Asado al carbón.' },
      { name: 'Queso Provoleta a la Parrilla', price: '$185.00', desc: 'Fundido al carbón con orégano y chimichurri.' },
      { name: 'Jugo de Carne de la Casa', price: '$88.00', desc: 'Concentrado caliente de res hecho en casa.' },
    ],
  },
  empanadas: {
    label: 'Empanadas',
    banner: 'Todas nuestras empanadas horneadas al momento tienen un precio único de $64.00 c/u.',
    items: [
      { name: 'Empanadas Argentinas Tradicionales', price: '$64.00', desc: 'Carne, Elote, Espinacas o Queso. Horneadas al momento con repulgue artesanal.', img: '/img/dish_empanadas.jpeg' },
      { name: 'Empanada de Carne', price: '$64.00', desc: 'Relleno tradicional argentino de carne picada.' },
      { name: 'Empanada de Elote y Queso', price: '$64.00', desc: 'Granos de elote tierno y queso fundido.' },
      { name: 'Empanada de Espinacas a la Crema', price: '$64.00', desc: 'Espinacas frescas salteadas con crema.' },
    ],
  },
  bebidas: {
    label: 'Vinos y Postres',
    banner: 'Postres caseros, vinos de mesa y coctelería.',
    items: [
      { name: 'Postre de la Casa (Flan con Cereza)', price: '$95.00', desc: 'Suave crema horneada, lluvia de galleta y cereza marrasquino.' },
      { name: 'Alma Mora - Malbec', price: '$630.00', desc: 'Vino Tinto argentino ideal para carnes.' },
      { name: 'Jarra de Clericot 1.5 Lt.', price: '$455.00', desc: 'Clericot tradicional con fruta fresca de temporada.' },
      { name: 'Copa de Clericot 300 ml', price: '$150.00', desc: 'Preparado al momento.' },
    ],
  },
};