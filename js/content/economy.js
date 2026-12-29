export const VENUES={
  dealer:{name:'Автосалон',x:58.2,z:-262.8,description:'Новые машины из закрытого каталога.'},
  tuning:{name:'Мастерская тюнинга',x:85,z:-250,description:'Окраска и обвесы для личных машин.'},
  cafe:{name:'Кафе в «Галактике»',x:-500,z:621,description:'Перекус и короткий отдых.'},
  club:{name:'Клуб в «Галактике»',x:-479,z:610,description:'Танцпол и световое шоу.'},
};

export const CARS=[
  {id:'tenet-t7',name:'TENET T7',price:38000,profile:1,color:0x70858d,length:4.69,width:1.9,mass:1650,belt:1.05,top:1.72,base:2.72,wind:[-1.42,-.75,1.30,1.85],power:5.4,max:32},
  {id:'tank-300',name:'TANK 300',price:52000,profile:1,color:0x68705b,length:4.76,width:1.93,mass:2150,belt:1.16,top:1.91,base:2.75,wind:[-1.35,-.84,1.80,2.1],power:5,max:29},
  {id:'bmw-m5',name:'BMW M5',price:94000,profile:3,color:0x315e89,length:4.97,width:1.90,mass:1820,belt:1.02,top:1.47,base:2.98,wind:[-1.54,-.54,.53,1.87],power:8.1,max:43},
  {id:'audi-a7',name:'Audi A7',price:88000,profile:5,color:0x555e68,length:4.99,width:1.92,mass:1780,belt:.98,top:1.43,base:2.93,wind:[-1.48,-.52,1.00,1.92],power:7.4,max:40},
  {id:'ferrari-458',name:'Ferrari 458',price:190000,profile:3,color:0xc52c24,length:4.53,width:1.94,mass:1485,belt:.83,top:1.22,base:2.65,wind:[-1.42,-.52,.47,1.56],power:10.4,max:51},
];
export const PAINTS=[{id:'silver',name:'Серебристый',color:0xbac2c5},{id:'blue',name:'Синий',color:0x2861a3},
  {id:'red',name:'Красный',color:0xb82e2b},{id:'black',name:'Чёрный',color:0x25282c},{id:'white',name:'Белый',color:0xe9e9df}];
export const TUNING={paint:1500,kit:6000};
export const MEALS=[{id:'coffee',name:'Кофе и десерт',price:650,seconds:90},{id:'lunch',name:'Обед',price:1100,seconds:180}];
export const CLUB_PRICE=1800;
export const DANCE_PRICE=0;
