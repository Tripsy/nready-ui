import type { AddressModel } from '@/models/address.model';
import type { ArticleModel } from '@/models/article.model';
import type { BrandModel } from '@/models/brand.model';
import type { CarrierModel } from '@/models/carrier.model';
import type { CartModel } from '@/models/cart.model';
import type { CashFlowModel } from '@/models/cash-flow.model';
import type { CategoryModel } from '@/models/category.model';
import type { ClientModel } from '@/models/client.model';
import type { ClientAddressModel } from '@/models/client-address.model';
import type { ClientLedgerEntryModel } from '@/models/client-ledger.model';
import type { CommentModel } from '@/models/comment.model';
import type { ComplaintModel } from '@/models/complaint.model';
import type { CronHistoryModel } from '@/models/cron-history.model';
import type { DiscountModel } from '@/models/discount.model';
import type { DocumentSeriesModel } from '@/models/document-series.model';
import type { ExchangeRateModel } from '@/models/exchange-rate.model';
import type { CostOverFloorModel, GrnModel } from '@/models/grn.model';
import type { ImageModel } from '@/models/image.model';
import type { InvoiceModel } from '@/models/invoice.model';
import type { LogDataModel } from '@/models/log-data.model';
import type { LogHistoryModel } from '@/models/log-history.model';
import type { MailQueueModel } from '@/models/mail-queue.model';
import type { OrderModel } from '@/models/order.model';
import type { OrderReturnModel } from '@/models/order-return.model';
import type { PermissionModel } from '@/models/permission.model';
import type { PlaceModel } from '@/models/place.model';
import type { ProductModel } from '@/models/product.model';
import type { ProductCategoryAttributeModel } from '@/models/product-category-attribute.model';
import type { ProductVariantModel } from '@/models/product-variant.model';
import type { RatingModel } from '@/models/rating.model';
import type { ReviewModel } from '@/models/review.model';
import type { ShippingModel } from '@/models/shipping.model';
import type { StockAdjustmentModel } from '@/models/stock-adjustment.model';
import type {
	SubscriptionModel,
	SubscriptionPlanModel,
} from '@/models/subscription.model';
import type { TemplateModel } from '@/models/template.model';
import type { TermModel } from '@/models/term.model';
import type { UserModel } from '@/models/user.model';
import type { VatRateModel } from '@/models/vat-rate.model';
import type { VendorModel } from '@/models/vendor.model';
import type { WarehouseModel } from '@/models/warehouse.model';
import type {
	LowStockModel,
	WarehouseMovementModel,
} from '@/models/warehouse-movement.model';

export type DatasourceModels = {
	// `account` is a virtual data source (no list endpoint) - its entry is the
	// current authenticated user; used only for the account self-service windows.
	account: UserModel;
	address: AddressModel;
	article: ArticleModel;
	brand: BrandModel;
	carrier: CarrierModel;
	cart: CartModel;
	'cash-flow': CashFlowModel;
	category: CategoryModel;
	client: ClientModel;
	/*
	 * A client's billing and delivery addresses. No dashboard page of its own - they are managed
	 * from the client they belong to, through `ManagerAddressesClient`.
	 */
	'client-address': ClientAddressModel;
	/*
	 * Read-only and always scoped to one client: the API addresses it by the client in the path,
	 * so the listing stays empty until the filter names one.
	 */
	'client-ledger': ClientLedgerEntryModel;
	comment: CommentModel;
	complaint: ComplaintModel;
	'cron-history': CronHistoryModel;
	discount: DiscountModel;
	'document-series': DocumentSeriesModel;
	'exchange-rate': ExchangeRateModel;
	// Goods received notes - the only way stock enters a warehouse; `items` come with the read only
	grn: GrnModel;
	image: ImageModel;
	invoice: InvoiceModel;
	'log-data': LogDataModel;
	'log-history': LogHistoryModel;
	'mail-queue': MailQueueModel;
	order: OrderModel;
	/*
	 * One parcel of an order. An order may have several, each leaving from its own warehouse, which
	 * is what lets a basket whose goods sit in two places travel as two shipments.
	 */
	shipping: ShippingModel;
	// A return authorization - the request and the decision; the goods travel on a `return` shipping
	'order-return': OrderReturnModel;
	// One per order line bought under a plan; renewed by the backend's cron, paused or canceled here
	subscription: SubscriptionModel;
	/*
	 * The terms a variant is sold under as a subscription. Gated on `subscription` like the
	 * backend policy - plans have no permission of their own.
	 */
	'subscription-plan': SubscriptionPlanModel;
	permission: PermissionModel;
	place: PlaceModel;
	product: ProductModel;
	/*
	 * What a product in a category must say about itself. Gated on `product` like the backend
	 * policy, and it has no dashboard page of its own - the definitions are managed from the
	 * category they belong to, through `ManagerAttributesCategory`.
	 */
	'product-category-attribute': ProductCategoryAttributeModel;
	// The same catalog listed by the sellable unit - read-only, and gated on `product`.
	'product-variant': ProductVariantModel;
	rating: RatingModel;
	review: ReviewModel;
	template: TemplateModel;
	term: TermModel;
	user: UserModel;
	'vat-rate': VatRateModel;
	vendor: VendorModel;
	warehouse: WarehouseModel;
	// The stock ledger - read-only, every row posted by the document that moved the goods
	'warehouse-movement': WarehouseMovementModel;
	/*
	 * Tracked variants at or under their low-stock threshold - a report over the ledger, gated as
	 * a `find` of `warehouse-movement` and keyed by `variant_id`, having no id of its own.
	 */
	'low-stock': LowStockModel;
	/*
	 * Price rows whose floor is under the variant's cost - a report over receipts and prices,
	 * gated as a `find` of `grn`, keyed by position, having no id of its own.
	 */
	'cost-over-floor': CostOverFloorModel;
	// Write-offs and shelf counts entered by hand - posted, then reversed at most once
	'stock-adjustment': StockAdjustmentModel;
};

export type DataSourceKey = keyof DatasourceModels;
