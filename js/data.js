/* Survival Energy · dados das peças, cartazes e paradas do tour.
   Usado pelo diálogo de peça (main.js) e pelos pontos clicáveis do cenário 3D (favela3d.min.js).
   Preços: The Game Collective, consultados em 7 de dezembro de 2026. */
(function () {
  var LOJA = 'https://www.survivalenergy.com.br';
  var TGC = 'https://thegamecollective.com.br/products/';
  var dez = 'Campanha Survival Dez · dezembro de 2025';
  function tee(name, short, still, alt, text) {
    return { name: name, short: short, kicker: dez, img: 'img/look/' + still + '-849.webp', alt: alt, text: text, price: 'Drops na loja oficial', link: LOJA, linkLabel: 'Abrir a loja' };
  }
  var regata = {
    name: 'Regata Survival Dupla Face Furada', short: 'Regata dupla face', kicker: 'The Game Collective',
    img: 'img/pecas/regata-frente-1000.webp', alt: 'Regata dupla face com Jesus, número 55 e Survival em vermelho',
    price: 'R$ 369,99 · esgotada em todos os tamanhos', text: 'Regata furada de dupla face: de um lado o rosto de Jesus com o 55 e o nome Survival em vermelho, do outro o logo em letra cursiva.',
    link: TGC + 'regata-survival-dupla-face-furada', linkLabel: 'Abrir na The Game Collective'
  };
  window.SE = {
    pieces: {
      'regata-frente': regata,
      'regata-costas': Object.assign({}, regata, { img: 'img/pecas/regata-costas-1000.webp', alt: 'Lado preto da regata dupla face, com Survival em letra cursiva' }),
      shorts: {
        name: 'Shorts Sarja Survival Logo Preta', short: 'Shorts de sarja', kicker: 'The Game Collective',
        img: 'img/pecas/shorts-1000.webp', alt: 'Shorts de sarja preto com a onça e o nome Survival bordados',
        price: 'R$ 269,99 · só o tamanho 46 disponível', text: 'Shorts de sarja preta com a onça e o nome Survival bordados na perna.',
        link: TGC + 'shorts-sarja-survival-logo-preta', linkLabel: 'Abrir na The Game Collective'
      },
      meias: {
        name: 'Survival Spray Logo Pack', short: 'Meias spray', kicker: 'The Game Collective',
        img: 'img/pecas/meias-1000.webp', alt: 'Meias brancas com o logo Survival em spray',
        price: 'R$ 109,99 · esgotado', text: 'Pack com 2 pares de meias com o logo Survival em spray.',
        link: TGC + 'survival-spray-logo-pack', linkLabel: 'Abrir na The Game Collective'
      },
      'tee-onca-degrade': tee('Camiseta onça degradê', 'Onça degradê', 'SITE_33', 'Modelo de camiseta coral degradê com a onça', 'Camiseta coral com degradê, a onça do logo e o nome Survival em letra gótica.'),
      'tee-onca-preta': tee('Camiseta onça preta', 'Onça preta', 'SITE_10', 'Modelo de camiseta preta lavada com a onça', 'Camiseta preta de lavagem desbotada com a onça e o nome Survival em branco.'),
      'tee-azul': tee('Camiseta azul Nova Ordem', 'Azul Nova Ordem', 'SITE_12', 'Modelo de camiseta azul com estampa de anúncio', 'Camiseta azul com estampa que imita um anúncio de rua: Survival, Nova Ordem e o endereço da loja.'),
      'tee-amarela': tee('Camiseta amarela Nova Ordem', 'Amarela Nova Ordem', 'SITE_23', 'Modelo de camiseta amarela com estampa em verde', 'A mesma estampa de anúncio em verde sobre a camiseta amarela.'),
      'tee-mapa': tee('Camiseta mapa preta', 'Mapa preta', 'SITE_9', 'Modelo de camiseta preta com mapa', 'Mapa-múndi azul com o nome Survival e a frase A Nova Ordem na América Latina.'),
      'tee-mapa-branca': tee('Camiseta mapa branca', 'Mapa branca', 'SITE_15', 'Modelo de camiseta branca com mapa', 'A estampa do mapa sobre a camiseta branca.'),
      'tee-palhaco': tee('Camiseta palhaço', 'Palhaço', 'SITE_22', 'Modelo de camiseta branca com palhaço', 'Camiseta branca com um palhaço em preto e branco e o nome Survival.'),
      'tee-guadalupe': tee('Camiseta Guadalupe', 'Guadalupe', 'SITE_25', 'Modelo de camiseta preta com Nossa Senhora de Guadalupe', 'Camiseta preta com a imagem de Nossa Senhora de Guadalupe emoldurada em dourado.'),
      'tee-55': tee('Camiseta +55', '+55', 'SITE_24', 'Modelo de camiseta preta +55', 'O código do Brasil, .com.br e Survival em letras brancas sobre a camiseta preta.'),
      'tee-costas': tee('Camiseta logo nas costas', 'Logo nas costas', 'SITE_26', 'Costas de camiseta preta com Survival em letra cursiva', 'Camiseta preta com o nome Survival em letra cursiva nas costas.'),
      'tee-foto': tee('Camiseta foto', 'Foto', 'SITE_19', 'Modelo de camiseta preta com foto em preto e branco', 'Camiseta preta com uma foto em preto e branco no peito.'),
      'conjunto-preto': tee('Camiseta e bermuda pretas', 'Conjunto preto', 'SITE_27', 'Modelo de camiseta preta e bermuda de tela preta com o logo Survival', 'Camiseta preta com Survival em letra de pichação no peito e bermuda de tela preta com a onça e o nome Survival.')
    },
    posters: {
      SITE_33: { name: 'Lookbook Survival Dez, foto 1', img: 'img/look/SITE_33-849.webp', alt: 'Modelo de camiseta coral degradê com a onça' },
      SITE_10: { name: 'Lookbook Survival Dez, foto 2', img: 'img/look/SITE_10-849.webp', alt: 'Modelo de camiseta preta com a onça' },
      SITE_12: { name: 'Lookbook Survival Dez, foto 3', img: 'img/look/SITE_12-849.webp', alt: 'Modelo de camiseta azul com estampa Survival' },
      SITE_15: { name: 'Lookbook Survival Dez, foto 4', img: 'img/look/SITE_15-849.webp', alt: 'Modelo de camiseta branca com mapa' },
      SITE_19: { name: 'Lookbook Survival Dez, foto 5', img: 'img/look/SITE_19-849.webp', alt: 'Modelo de camiseta preta com foto' },
      SITE_22: { name: 'Lookbook Survival Dez, foto 6', img: 'img/look/SITE_22-849.webp', alt: 'Modelo de camiseta branca com palhaço' },
      SITE_23: { name: 'Lookbook Survival Dez, foto 7', img: 'img/look/SITE_23-849.webp', alt: 'Modelo de camiseta amarela Survival' },
      SITE_24: { name: 'Lookbook Survival Dez, foto 8', img: 'img/look/SITE_24-849.webp', alt: 'Modelo de camiseta preta +55' },
      SITE_25: { name: 'Lookbook Survival Dez, foto 9', img: 'img/look/SITE_25-849.webp', alt: 'Modelo de camiseta preta com Guadalupe' },
      SITE_26: { name: 'Lookbook Survival Dez, foto 10', img: 'img/look/SITE_26-849.webp', alt: 'Modelo de costas com Survival em letra cursiva' },
      SITE_27: { name: 'Lookbook Survival Dez, foto 11', img: 'img/look/SITE_27-849.webp', alt: 'Modelo de camiseta e bermuda pretas' },
      SITE_9: { name: 'Lookbook Survival Dez, foto 12', img: 'img/look/SITE_9-849.webp', alt: 'Modelo de camiseta preta com mapa' },
      'nova-ordem': { name: 'A Nova Ordem na América Latina', short: 'Nova Ordem', img: 'img/look/cartaz-nova-ordem.webp', alt: 'Cartaz amarelo com a onça e A Nova Ordem na América Latina', text: 'O lema da marca, na bio do Instagram e na página da loja oficial.' },
      'mais-55': { name: '+55', short: '+55', img: 'img/look/cartaz-mais-55.webp', alt: 'Cartaz preto com +55 em letras grandes', text: 'O código do Brasil, estampado na camiseta preta da campanha.' }
    },
    brand: {
      'mural-onca': { name: 'A onça da Survival', short: 'A onça', img: 'img/look/cartaz-onca.webp', alt: 'A onça do logo Survival em amarelo sobre preto', text: 'O bicho do logo, aqui pintado no muro da loja: dentes à mostra, rabo enrolado e pintas pelo corpo.' },
      'nova-ordem': { name: 'A Nova Ordem na América Latina', short: 'Nova Ordem', img: 'img/look/cartaz-nova-ordem.webp', alt: 'Cartaz amarelo com A Nova Ordem na América Latina', text: 'O lema da marca, pintado na mureta da laje. É a frase da bio do Instagram e da loja oficial.' }
    },
    stops: [
      { title: 'Rua · arara na calçada', text: 'Quatro camisetas da campanha Survival Dez na porta da loja. Toque nos pontos para ver cada peça.' },
      { title: 'Escadaria · lambe-lambes', text: 'As fotos da campanha coladas na subida. Toque num cartaz para ver a foto inteira.' },
      { title: 'Beco · os varais', text: 'Regata dupla face, shorts de sarja, meias e camisetas nos varais, de uma janela a outra. Olhe para cima.' },
      { title: 'Laje · a vista', text: 'Quatro camisetas na arara da laje e A Nova Ordem na América Latina pintada na mureta, com a cidade no horizonte.' }
    ]
  };
})();
