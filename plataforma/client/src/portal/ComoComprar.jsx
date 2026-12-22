// Cómo funciona la compra. Todo lo que dice aquí lo respalda el proceso real:
// si cambia la matriz, la comisión o el registro, hay que revisar este texto.
import { Link } from 'react-router-dom';
import { usePortal, useTitulo } from './contexto.jsx';

const PASOS = [
  ['Cree su cuenta', 'Necesita razón social, RUT y un correo. Con la cuenta creada ya puede entrar y seguir el estado de su registro.'],
  ['Revisamos sus antecedentes', 'Verificamos los datos de cada comprador (due diligence) antes de habilitarlo. Le avisamos por correo cuando pueda ofertar.'],
  ['Presente su oferta', 'Indique el monto en dólares o en pesos, el plazo en que retiraría y la forma de pago. Recibirá una confirmación por correo.'],
  ['Evaluamos las ofertas', 'No decide solo el precio: también cuentan el plazo de retiro, la experiencia y antecedentes del comprador, y la forma de pago. Todos los oferentes reciben el resultado.'],
  ['Pague y retire', 'Si se adjudica, le contactamos para coordinar el pago y el retiro. La comisión de intermediación se paga antes de retirar.'],
];
const DUDAS = [
  ['¿Qué pago además de mi oferta?', 'El IVA y una comisión de intermediación, que es un porcentaje del valor ofertado. Cada aviso informa el porcentaje vigente, y al ofertar verá el total estimado antes de enviar.'],
  ['¿Hasta cuándo puedo ofertar?', 'Cada aviso indica el último día en que recibe ofertas. Pasado ese día deja de aparecer en el catálogo.'],
  ['¿Puedo ofertar en pesos?', 'Sí. Para comparar las ofertas, las que vienen en pesos se convierten al dólar del día en que se presentan. Ese tipo de cambio queda fijo.'],
  ['¿Puede ofertar una persona natural?', 'Sí. Al presentar la oferta se indica si es a nombre de una persona o de una empresa.'],
  ['¿Por qué veo descripciones en inglés?', 'Son las del catálogo de materiales de Minera Escondida. El título en español es una referencia; para confirmar compatibilidad use la descripción original y el N° de parte.'],
  ['¿Me pueden pedir más documentos?', 'Sí. Antes de adjudicar se puede solicitar información contable o legal de su empresa para validar la oferta.'],
];

export default function ComoComprar() {
  const { esComprador, setVentana } = usePortal();
  useTitulo('Cómo comprar');
  return (
    <div className="po-in po-pagina po-como">
      <h1 className="po-h1">Cómo comprar</h1>
      <p className="po-intro">La venta es por oferta: cada aviso recibe propuestas hasta su fecha de cierre y se adjudica con una matriz de evaluación.</p>
      <ol className="po-pasos">
        {PASOS.map(([t, d]) => <li key={t}><h2>{t}</h2><p>{d}</p></li>)}
      </ol>
      <div className="po-fila-btn">
        {!esComprador && <button type="button" className="po-btn principal" onClick={() => setVentana({ tipo: 'registro' })}>Crear cuenta</button>}
        <Link className="po-btn" to="/portal">Ver avisos abiertos</Link>
      </div>
      <section className="po-dudas" id="preguntas">
        <h2>Preguntas frecuentes</h2>
        <dl>{DUDAS.map(([p, r]) => <div key={p}><dt>{p}</dt><dd>{r}</dd></div>)}</dl>
      </section>
    </div>
  );
}
