import { type Codigos, Iman, segmentosDe, trazosDe } from './iman';

const op: Codigos = {
  save: 1, restore: 2, transform: 3, paintFormXObjectBegin: 4, paintFormXObjectEnd: 5,
  beginAnnotation: 6, endAnnotation: 7, constructPath: 8, beginMarkedContent: 90,
  beginMarkedContentProps: 91,
  endMarkedContent: 92,
  endPath: 28,
};
const lista = (...l: [number, unknown][]) => ({ fnArray: l.map((x) => x[0]), argsArray: l.map((x) => x[1]) });
const trazo = (...d: number[]): [number, unknown] => [8, [20, [d], []]];

describe('líneas del plano', () => {
  it('sigue las transformaciones y cierra las figuras', () => {
    const vista = [1, 0, 0, -1, 0, 100];
    expect(
      segmentosDe(
        lista([1, null], [3, [2, 0, 0, 2, 10, 0]], trazo(0, 0, 0, 1, 10, 0, 1, 10, 10, 4), [2, null], trazo(0, 0, 0, 1, 0, 50)),
        op,
        vista,
      ),
    ).toEqual([[10, 100, 30, 100], [30, 100, 30, 80], [30, 80, 10, 100], [0, 100, 0, 50]]);
  });
  it('sigue los bloques anidados', () => {
    const b = lista([4, [[1, 0, 0, 1, 5, 5], null]], trazo(0, 0, 0, 1, 10, 0), [5, null], trazo(0, 0, 0, 1, 10, 0));
    expect(segmentosDe(b, op, [1, 0, 0, 1, 0, 0])).toEqual([[5, 5, 15, 5], [0, 0, 10, 0]]);
  });
  it('omite recortes, notas, letras y curvas', () => {
    const l = lista(
      [8, [28, [[0, 0, 0, 1, 50, 0]], []]],
      [8, [28, [null], null]],
      [6, []], trazo(0, 0, 0, 1, 50, 0), [7, null],
      trazo(0, 0, 0, 1, 2, 0),
      trazo(0, 0, 0, 2, 1, 1, 2, 2, 50, 50, 1, 60, 50),
    );
    expect(segmentosDe(l, op, [1, 0, 0, 1, 0, 0])).toEqual([[50, 50, 60, 50]]);
  });
});

describe('Iman', () => {
  const iman = new Iman([[0, 0, 500, 0], [100, -200, 100, 300], [300, 0.6, 300, 90]]);
  it('va a extremos y a cruces', () => {
    expect(iman.buscar([4, 3], 10)).toEqual([0, 0]);
    expect(iman.buscar([104, 5], 10)).toEqual([100, 0]);
  });
  it('une esquinas que casi se tocan', () => expect(iman.buscar([299, -1], 5)).toEqual([300, 0]));
  it('lejos de una esquina no mueve el punto', () => {
    expect(iman.buscar([200, 1], 10)).toBeNull();
    expect(iman.buscar([400, 200], 10)).toBeNull();
  });
  it('sin líneas está vacío', () => expect(new Iman([]).vacio).toBe(true));
});

describe('trazosDe', () => {
  it('conserva la capa de cada trazo, también dentro de otras marcas', () => {
    const trazo = [20, [new Float32Array([0, 0, 0, 1, 10, 0, 1, 10, 5, 4])], null];
    const lista = {
      fnArray: [op.beginMarkedContentProps, op.constructPath, op.beginMarkedContent, op.constructPath, op.endMarkedContent, op.endMarkedContent, op.constructPath],
      argsArray: [['OC', { type: 'OCG', id: '7R' }], trazo, ['Span'], trazo, null, null, trazo],
    };
    const t = trazosDe(lista, op, [1, 0, 0, -1, 0, 100], (id) => (id === '7R' ? 'A-Puertas' : '?'));
    expect(t.map((x) => x.capa)).toEqual(['A-Puertas', 'A-Puertas', '']);
    expect(t[0]).toMatchObject({ curvo: false, puntos: [[0, 100], [10, 100], [10, 95], [0, 100]] });
  });
});
