/** Admin · Orders. Same CRUD as the dispatcher; kept as a thin page for routing. */
import OrdersManager from "../../components/OrdersManager.jsx";

export default function AdminOrders() {
  return <OrdersManager title="all orders" />;
}
