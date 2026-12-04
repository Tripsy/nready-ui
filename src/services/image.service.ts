import {
	ApiRequest,
	getResponseData,
	resolveRequestPath,
} from '@/helpers/api.helper';
import type {
	ImageModel,
	ImageSection,
	ImageStorage,
} from '@/models/image.model';
import type { ApiResponseFetch } from '@/types/api.type';
import type { EntityId } from '@/types/entity-id.type';
import type { ImagePropertiesType } from '@/types/image.type';

export type StoredImageFile = {
	path: string;
	storage: ImageStorage;
	// Read by the backend from the stored bytes
	properties: ImagePropertiesType;
};

export async function createImage<P>(
	params: Partial<P>,
	section: ImageSection,
	entity_id: EntityId,
): Promise<ApiResponseFetch<ImageModel>> {
	return await new ApiRequest().doFetch(
		`/${resolveRequestPath('image')}/${section}/${entity_id}`,
		{
			method: 'POST',
			body: JSON.stringify(params),
		},
	);
}

export async function orderUpdate(
	section: ImageSection,
	entity_id: EntityId,
	positions: { id: EntityId; sort_order: number }[],
): Promise<ApiResponseFetch<null>> {
	return await new ApiRequest().doFetch(
		`/${resolveRequestPath('image')}/${section}/${entity_id}/order`,
		{
			method: 'PATCH',
			body: JSON.stringify({
				positions,
			}),
		},
	);
}

/**
 * Store a file through the backend (`POST /images/upload`) under the entity it belongs to, and
 * return where it landed - what `createImage` registers next.
 *
 * Throws an `ApiError` when the backend refuses the file (413 too large, 415 not an image).
 */
export async function uploadImageFile(
	file: File,
	section: ImageSection,
	entity_id: EntityId,
): Promise<StoredImageFile> {
	const formData = new FormData();
	formData.append('file', file);
	formData.append('section', section);
	formData.append('entity_id', entity_id);

	const response = await new ApiRequest().doFetch<StoredImageFile>(
		`/${resolveRequestPath('image')}/upload`,
		{
			method: 'POST',
			body: formData,
		},
	);

	const stored = getResponseData(response);

	if (!stored) {
		throw new Error('Image upload returned no file');
	}

	return stored;
}

/**
 * Take back an uploaded file that was never registered - the image row it was made for failed
 * to save. A registered file is removed by the backend when its row is deleted, so this is
 * never needed after a delete.
 */
export async function discardImageUpload(
	path: string,
	section: ImageSection,
): Promise<void> {
	await new ApiRequest().doFetch(`/${resolveRequestPath('image')}/upload`, {
		method: 'DELETE',
		body: JSON.stringify({ path, section }),
	});
}
